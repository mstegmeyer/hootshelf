#!/bin/sh
set -e

# Runs the server as the owner of the data folder, so a host folder such as a
# NAS share works without changing its permissions. A folder Docker created
# for a bind mount belongs to root; it is handed to the node user first, so
# the server never runs as root. With --user, the given user is kept.
if [ "$(id -u)" = 0 ]; then
  [ "$(stat -c %u "$DATA_DIR")" = 0 ] && chown node:node "$DATA_DIR"
  owner=$(stat -c %u:%g "$DATA_DIR")
  [ "$(stat -c %u "$LIBRARY_DIR")" = 0 ] && chown "$owner" "$LIBRARY_DIR"
  exec su-exec "$owner" "$@"
fi
exec "$@"
