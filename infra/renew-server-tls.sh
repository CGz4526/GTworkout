#!/usr/bin/env bash
# Certbot deploy hook for host-Nginx webroot renewal (no container downtime).
set -euo pipefail
umask 077
case ${1:-} in
  pre|post)
    # Host Nginx now serves ACME challenges directly via webroot; never stop workout web container.
    exit 0
    ;;
  deploy)
    [[ ${RENEWED_LINEAGE:-} == /etc/letsencrypt/live/gtworkout.top ]] || exit 0
    openssl x509 -in "$RENEWED_LINEAGE/fullchain.pem" -noout -checkhost gtworkout.top
    install -m 0644 "$RENEWED_LINEAGE/fullchain.pem" /opt/workout/tls/fullchain.pem
    install -m 0600 "$RENEWED_LINEAGE/privkey.pem" /opt/workout/tls/privkey.pem
    id=$(docker ps -q --filter label=com.docker.compose.project=workout-prod --filter label=com.docker.compose.service=web)
    if [[ -n $id ]]; then
      docker exec "$id" nginx -s reload > /dev/null
    fi
    if systemctl is-active --quiet nginx; then
      systemctl reload nginx
    fi
    ;;
  *) echo 'Usage: renew-server-tls.sh pre|deploy|post' >&2; exit 1 ;;
esac
