#!/usr/bin/env bash
# Source only. Credentials stay on the server and in process memory; never use set -x.
if [[ -f /opt/workout/config/push-public-key && -f /opt/workout/config/push-private-key ]]; then
  [[ $(stat -c '%a' /opt/workout/config/push-private-key) == 600 ]]
  export WORKOUT_PUSH_PUBLIC_KEY=$(cat /opt/workout/config/push-public-key)
  export WORKOUT_PUSH_PRIVATE_KEY=$(cat /opt/workout/config/push-private-key)
fi
