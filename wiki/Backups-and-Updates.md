# Backups and updates

## Backups

Back up all three volumes, with the server stopped: while it runs, the newest
changes are not in `library.db` yet. In the folder of your
`docker-compose.yml`:

```sh
docker compose stop
docker compose cp hootshelf:/data ./backup-data
docker compose cp hootshelf:/ebook ./backup-ebook
docker compose cp hootshelf:/audiobook ./backup-audiobook
docker compose start
```

If you saved a Google Books API key on the
**Catalogues** page, it is stored in `library.db` and therefore included in
database backups — treat backups accordingly.

## Updating

`latest` is the newest release; to update only when you choose, put a version
such as `0.2` or `0.2.0` in place of `latest`. Run `docker compose pull` and
`docker compose up -d` to update.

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
have to be added again.

1. Stop the server with `docker compose stop`.
2. Open a shell in the volumes with
   `docker compose run --rm --entrypoint sh hootshelf`, and check with
   `ls -l /data` that `library.before-update.db` is from the day of the update.
   An update that did not change the database wrote none; then leave the files
   alone and go on with step 4.
3. In `/data`, delete `library.db-wal` and `library.db-shm` if they are there,
   and rename `library.before-update.db` to `library.db`.
4. Put the older version in place of `latest` and run `docker compose up -d`.

### From 0.3 or earlier

The e-book folder moved. Change the mount `/library` to `/ebook` (and
`LIBRARY_DIR` to `EBOOK_DIR`), and add a mount for `/audiobook`. The container
refuses to start while something is mounted at `/library`.
