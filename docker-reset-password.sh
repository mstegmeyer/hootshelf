#!/bin/sh
set -e

export DATA_DIR="${DATA_DIR:-/data}"

# `docker compose exec` skips the entrypoint and starts as root, so this
# switches to the user the server runs as: the owner of the data folder.
if [ "$(id -u)" = 0 ]; then
  exec su-exec "$(stat -c %u:%g "$DATA_DIR")" "$0" "$@"
fi

exec node /app/apps/server/dist/reset-password.js "$@"
