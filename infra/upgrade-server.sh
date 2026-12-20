#!/usr/bin/env bash
# Explicitly approved upgrade; reuse the existing protected database credential and volume.
set -euo pipefail
umask 077
[[ ${1:-} == --database-approved && ${2:-} == /opt/workout/releases/training-v1-* ]]
target=$2
test -f /opt/workout/config/active-release
test -f /opt/workout/config/database-password
[[ $(stat -c '%a' /opt/workout/config/database-password) == 600 ]]
cd "$target"
sha256sum -c SHA256SUMS > /dev/null
bash ./backup-server.sh
export WORKOUT_DOMAIN=gtworkout.top WORKOUT_TLS_DIR=/opt/workout/tls
export WORKOUT_DB_PASSWORD=$(cat /opt/workout/config/database-password)
export WORKOUT_TRAINING_WRITE_ENABLED=true WORKOUT_TRAINING_SCHEMA_APPROVED=yes WORKOUT_REGISTRATION_ENABLED=false
unset WORKOUT_DEEPSEEK_API_KEY WORKOUT_DEEPSEEK_MODEL
# Behind host Nginx reverse proxy: keep container bound to 127.0.0.1:8088/8443 (no --publish).
bash ./start-server.sh --database-approved
printf '%s\n' "$target" > /opt/workout/config/active-release
bash ./backup-server.sh
echo 'APPROVED_UPGRADE_HEALTHY_EXISTING_VOLUME_RETAINED'
