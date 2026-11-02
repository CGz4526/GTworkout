#!/usr/bin/env bash
# Certbot hooks for standalone validation: stop only this project's web container.
set -euo pipefail
umask 077
case ${1:-} in
  pre)
    id=$(docker ps -q --filter label=com.docker.compose.project=workout-prod --filter label=com.docker.compose.service=web)
    [[ -n $id && $(printf '%s\n' "$id" | wc -l) == 1 ]]
    printf '%s\n' "$id" > /opt/workout/config/renew-web-id
    docker stop "$id" > /dev/null
    ;;
  deploy)
    [[ ${RENEWED_LINEAGE:-} == /etc/letsencrypt/live/gtworkout.top ]]
    openssl x509 -in "$RENEWED_LINEAGE/fullchain.pem" -noout -checkhost gtworkout.top
    install -m 0644 "$RENEWED_LINEAGE/fullchain.pem" /opt/workout/tls/fullchain.pem
    install -m 0600 "$RENEWED_LINEAGE/privkey.pem" /opt/workout/tls/privkey.pem
    ;;
  post)
    id=$(cat /opt/workout/config/renew-web-id)
    [[ $(docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$id") == workout-prod ]]
    [[ $(docker inspect --format '{{index .Config.Labels "com.docker.compose.service"}}' "$id") == web ]]
    docker start "$id" > /dev/null
    ;;
  *) echo 'Usage: renew-server-tls.sh pre|deploy|post' >&2; exit 1 ;;
esac
