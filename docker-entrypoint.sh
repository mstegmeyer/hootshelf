#!/bin/sh
set -e

# Guard for installs upgrading from 0.3 or earlier, when e-books lived at /library.
if [ -e /library ]; then
  echo "E-books moved from /library to /ebook: change the mount to /ebook, and mount a folder for audiobooks at /audiobook." >&2
  exit 1
fi

DATA_DIR="${DATA_DIR:-/data}"
EBOOK_DIR="${EBOOK_DIR:-/ebook}"
AUDIOBOOK_DIR="${AUDIOBOOK_DIR:-/audiobook}"
export DATA_DIR EBOOK_DIR AUDIOBOOK_DIR

mkdir -p "$DATA_DIR" "$EBOOK_DIR" "$AUDIOBOOK_DIR"

# Mounting a folder at /backup turns the backups on. It is never created here:
# backups inside the container would vanish with it.
if [ -z "$BACKUP_DIR" ] && [ -d /backup ]; then
  BACKUP_DIR=/backup
fi
export BACKUP_DIR

# Writes a file, because BusyBox's test -w reports a read-only mount as writable.
# Arguments: the server's uid:gid, then how to run a command as that user.
check_backup_dir() {
  [ -n "$BACKUP_DIR" ] || return 0
  user="$1"
  shift
  if ! "$@" sh -c 'touch "$1" && rm "$1"' sh "$BACKUP_DIR/.hootshelf-write-test" 2> /dev/null; then
    echo "Directory $BACKUP_DIR is not writable by $user, so no backups can be written there." >&2
    exit 1
  fi
}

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
  if [ -d "$BACKUP_DIR" ] && [ "$(stat -c %u "$BACKUP_DIR")" = 0 ]; then
    # A share may refuse a change of owner and still be writable; the write
    # test below decides.
    chown "$owner" "$BACKUP_DIR" 2> /dev/null || true
  fi

  for dir in "$DATA_DIR" "$EBOOK_DIR" "$AUDIOBOOK_DIR"; do
    if ! su-exec "$owner" test -w "$dir"; then
      echo "Directory $dir is not writable by $owner (owner of $DATA_DIR). Ensure all three storage directories are writable by the same UID/GID." >&2
      exit 1
    fi
  done
  check_backup_dir "$owner" su-exec "$owner"

  uid="${owner%%:*}"
  passwd_home=$(awk -F: -v uid="$uid" '$3 == uid { print $6; exit }' /etc/passwd)
  if [ -n "$passwd_home" ] && [ -d "$passwd_home" ]; then
    export HOME="$passwd_home"
  else
    export HOME=/tmp
  fi

  exec su-exec "$owner" "$@"
fi

for dir in "$DATA_DIR" "$EBOOK_DIR" "$AUDIOBOOK_DIR"; do
  if [ ! -w "$dir" ]; then
    echo "Directory $dir is not writable by $(id -u):$(id -g). Ensure all three storage directories are writable by the container user." >&2
    exit 1
  fi
done
check_backup_dir "$(id -u):$(id -g)" env

if ! awk -F: -v uid="$(id -u)" '$3 == uid { found = 1; exit } END { exit !found }' /etc/passwd; then
  export HOME=/tmp
fi

exec "$@"
