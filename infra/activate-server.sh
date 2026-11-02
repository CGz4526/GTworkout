#!/usr/bin/env bash
# Explicit first deployment only; never substitutes credentials for an existing volume.
set -euo pipefail
umask 077
[[ ${1:-} == --database-approved && ${2:-} == /opt/workout/releases/training-v1-* ]]
release=$2
test -f "$release/release.json"
test -z "$(docker ps -aq --filter label=com.docker.compose.project=workout-prod)"
test -z "$(docker volume ls -q --filter label=com.docker.compose.project=workout-prod)"
install -d -m 0700 /opt/workout/config /opt/workout/tls
test ! -e /opt/workout/config/database-password
openssl rand -hex 32 > /opt/workout/config/database-password
openssl rand -hex 20 > /opt/workout/config/owner-password
chmod 0600 /opt/workout/config/database-password /opt/workout/config/owner-password
install -m 0644 /etc/letsencrypt/live/gtworkout.top/fullchain.pem /opt/workout/tls/fullchain.pem
install -m 0600 /etc/letsencrypt/live/gtworkout.top/privkey.pem /opt/workout/tls/privkey.pem
export WORKOUT_DOMAIN=gtworkout.top WORKOUT_TLS_DIR=/opt/workout/tls
export WORKOUT_DB_PASSWORD=$(cat /opt/workout/config/database-password)
export WORKOUT_TRAINING_WRITE_ENABLED=true WORKOUT_TRAINING_SCHEMA_APPROVED=yes
export WORKOUT_REGISTRATION_ENABLED=true
unset WORKOUT_DEEPSEEK_API_KEY WORKOUT_DEEPSEEK_MODEL
cd "$release"
bash ./start-server.sh --database-approved
# Create the owner's account only while the entry is loopback-bound.
csrf=$(curl --fail --silent --show-error --resolve gtworkout.top:8443:127.0.0.1 \
  -c /opt/workout/config/bootstrap-cookies https://gtworkout.top:8443/api/v1/auth/csrf)
csrf_token=$(printf '%s' "$csrf" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')
python3 -c 'import json; print(json.dumps({"username":"cangyue","password":open("/opt/workout/config/owner-password").read().strip()}))' | \
  curl --fail --silent --show-error --resolve gtworkout.top:8443:127.0.0.1 \
  -b /opt/workout/config/bootstrap-cookies -H "X-CSRF-TOKEN: $csrf_token" \
  -H 'Content-Type: application/json' --data-binary @- \
  https://gtworkout.top:8443/api/v1/auth/register > /dev/null
export WORKOUT_REGISTRATION_ENABLED=false
bash ./start-server.sh --database-approved --publish
printf '%s\n' "$release" > /opt/workout/config/active-release
bash ./backup-server.sh
echo 'PRODUCTION_STARTED_OWNER_cangyue_PASSWORD_PROTECTED_ON_SERVER'
