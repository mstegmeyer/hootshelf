# Backups and updates

## Backups

The server can write a backup of the library every day while it runs. Mount a
folder at `/backup`, ideally one on another disk or a NAS. In
`docker-compose.yml`, or in your `docker-compose.override.yml`:

```yaml
services:
  hootshelf:
    volumes:
      - ./backup:/backup
```

Then run `docker compose up -d`. If the server cannot write to the folder, it
does not start, and `docker compose logs` says why.

### What a backup holds

Each backup is a folder named after its day (in UTC), such as `2026-12-22`,
with `library.db`, the covers and the sign-in secret `auth-secret` (not if you
set `AUTH_SECRET`). It contains the password hashes of your household and that
secret, so keep it where others cannot read it. If you saved a Google Books API
key under **Settings → Book catalogues**, it is stored in `library.db` and
therefore included in backups too.

[Transcripts](Transcripts.md) of audiobooks are in it as well,
about 250 kB for each hour of audio, so some 2 MB for an audiobook of 8 hours.
They also lie as VTT files beside the audio, so whoever saves `/audiobook` saves
them too.

The first backup is made as soon as the server starts with the folder mounted,
then one every day shortly after midnight UTC.

E-books and audiobooks are not in it. Copy `/ebook` and `/audiobook`
separately. The database remembers where each file lies, and files are
[renamed and moved](Files-and-Folders.md#when-files-move), so keep copies from
the same days as the backups.

### What is kept

The server keeps the 3 newest backups, the newest backup of each of the last
4 weeks and the newest backup of each of the last 6 months. It deletes the
others. To change the numbers, set `BACKUP_KEEP_DAILY`, `BACKUP_KEEP_WEEKLY`
and `BACKUP_KEEP_MONTHLY` (see [Configuration](Configuration.md)). If you lower
one, the backups that are too many are deleted after the next backup.

If a backup fails, for example because the NAS is away, the library goes on
working. The server tries again every hour, and `docker compose logs` shows
each failure.

### Restoring a backup

Everything entered after the backup was made is lost. If you restore `/ebook`
and `/audiobook` too, or files were renamed or moved since the backup, use
copies of the two folders from the same day as the database: otherwise the
library does not find its files.

A server that starts with an empty `/data` writes backups of that empty library
too, and after some days they replace the good ones. So restore soon, and pick
a day from before the loss. On a new machine, mount `/backup` and follow these
steps before the first `docker compose up`.

1. Stop the server with `docker compose stop`.
2. Open a shell in the volumes with
   `docker compose run --rm --entrypoint sh hootshelf`, and list the backups
   with `ls /backup`.
3. Put the day you picked into the first line, and run:

   ```sh
   day=2026-12-22
   [ "$(stat -c %u /data)" = 0 ] && chown node:node /data
   cd "/backup/$day" && test -f library.db &&
     rm -rf /data/library.db /data/library.db-wal /data/library.db-shm /data/covers &&
     cp -r . /data/ && chown -R "$(stat -c %u:%g /data)" /data && echo "Restored $day"
   ```

   If it does not say `Restored`, read the message above it. Nothing is deleted
   when the day does not exist or cannot be read. Some network shares do not let
   root read the backup and answer "Permission denied": then run
   `su-exec "$(stat -c %u:%g /data)" sh` and repeat this step.
4. Leave the shell with `exit`, and start the server with
   `docker compose up -d`.

A backup from an older version of Hootshelf is updated at the start. One from a
newer version needs that version or a later one.

E-books and audiobooks added after the backup are still on disk, but not in the
library.

### By hand

Without a folder at `/backup`, back up all three volumes, with the server
stopped: while it runs, the newest changes are not in `library.db` yet. In the
folder of your `docker-compose.yml`:

```sh
docker compose stop
docker compose cp hootshelf:/data ./backup-data
docker compose cp hootshelf:/ebook ./backup-ebook
docker compose cp hootshelf:/audiobook ./backup-audiobook
docker compose start
```

## Updating

`latest` is the newest release; to update only when you choose, put a version
such as `0.7` or `0.7.0` in place of `latest`. Run `docker compose pull` and
`docker compose up -d` to update.

Update the server before the phone apps. An app that needs a newer server says
"Update the server" and syncs nothing until then: the library on the device
stays usable, and your changes wait there.

Make a backup before an update. The server also keeps one copy itself: when an
update changes the database, it first writes `library.before-update.db` next to
`library.db` in `/data`, in place of the copy from the update before. That
takes about as much free space as `library.db` itself. Without the space the
server does not update the database; it stops, and `docker compose logs` says
why.

### Going back to an older version

If an update of the database fails, the server puts its copy back and stops,
and the log says what failed. Put the version you had before in place of
`latest` and run `docker compose up -d`: the library is as it was.

To go back after an update that worked, the older version needs the older
database. Everything entered since the update is lost, and books added since
have to be added again. If the update renamed files, as the one that brought
[Files and folders](Files-and-Folders.md#the-update-from-an-earlier-version)
does, also put back your copies of `/ebook` and `/audiobook` from before it.

1. Stop the server with `docker compose stop`.
2. Open a shell in the volumes with
   `docker compose run --rm --entrypoint sh hootshelf`, and check with
   `ls -l /data` that `library.before-update.db` is from the day of the update.
   An update that did not change the database wrote none; then leave the files
   alone and go on with step 4.
3. In `/data`, rename `library.db` to `library.after-update.db`, and
   `library.db-wal` and `library.db-shm`, if they are there, to
   `library.after-update.db-wal` and `library.after-update.db-shm`. Only these
   know the new names of your files, and lead back to the newer version. Then
   rename `library.before-update.db` to `library.db`.
4. Put the older version in place of `latest` and run `docker compose up -d`.

If audiobooks or e-books show as missing after that, `/ebook` or `/audiobook` is
not the copy from before the update. Do not remove or replace them before the
folders are back: the older version can delete other books' files with them.

### From 1.0.0 or earlier

E-books to import have a folder of their own, `/ebook/_import`. "Import e-books"
still lists those in `/audiobook/_import` too, but that is deprecated and ends
with version 2.0; see
[Upgrading to 2.0](https://github.com/mstegmeyer/hootshelf/blob/main/UPGRADE-2.0.md).

### From 0.3 or earlier

The e-book folder moved. Change the mount `/library` to `/ebook` (and
`LIBRARY_DIR` to `EBOOK_DIR`), and add a mount for `/audiobook`. The container
refuses to start while something is mounted at `/library`.
