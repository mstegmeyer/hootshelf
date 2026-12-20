# Backups and updates

## Backups

Back up all three volumes. If you saved a Google Books API key on the
**Catalogues** page, it is stored in `library.db` and therefore included in
database backups — treat backups accordingly.

## Updating

`latest` is the newest release; to update only when you choose, put a version
such as `0.2` or `0.2.0` in place of `latest`. Run `docker compose pull` and
`docker compose up -d` to update.

### From 0.3 or earlier

The e-book folder moved. Change the mount `/library` to `/ebook` (and
`LIBRARY_DIR` to `EBOOK_DIR`), and add a mount for `/audiobook`. The container
refuses to start while something is mounted at `/library`.
