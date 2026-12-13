#!/bin/sh
set -e

if [ -e /library ]; then
  echo "E-books moved from /library to /ebook: change the mount to /ebook, and mount a folder for audiobooks at /audiobook." >&2
  exit 1
fi

# Runs the server as the owner of the data folder, so a host folder such as a
# NAS share works without changing its permissions. A folder Docker created
# for a bind mount belongs to root; it is handed to the node user first, so
# the server never runs as root. With --user, the given user is kept.
if [ "$(id -u)" = 0 ]; then
  [ "$(stat -c %u "$DATA_DIR")" = 0 ] && chown node:node "$DATA_DIR"
  owner=$(stat -c %u:%g "$DATA_DIR")
  for dir in "$EBOOK_DIR" "$AUDIOBOOK_DIR"; do
    [ "$(stat -c %u "$dir")" = 0 ] && chown "$owner" "$dir"
  done
  exec su-exec "$owner" "$@"
fi
exec "$@"
