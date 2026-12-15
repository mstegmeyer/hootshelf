# Installation

## Docker Compose

In an empty folder:

```sh
curl -O https://raw.githubusercontent.com/mstegmeyer/hootshelf/main/docker-compose.yml
docker compose up -d
```

The image `ghcr.io/mstegmeyer/hootshelf`, also on Docker Hub as
`mstegmeyer/hootshelf`, runs on x86 and 64-bit ARM. In a checkout of this
repository, `docker compose up -d --build` builds the image from the source
instead.

Open <http://localhost:3000>. The first visitor creates the admin account;
after that there is no public sign-up, and the admin adds household members on
the Users page.

Your own settings go in a `docker-compose.override.yml`; see
[Configuration](configuration.md).

## Your files

The container has three volumes:

| Volume       | Holds                                                     |
| ------------ | --------------------------------------------------------- |
| `/data`      | The database `library.db` and the generated auth secret   |
| `/ebook`     | E-book files, as `<author>/<title>.epub` (or `.pdf`)      |
| `/audiobook` | Audiobooks, as `<author>/<title>/` with the tracks inside |

The author in a folder name is written surname first, as the book's "Sort as"
value.

Copy an audiobook, a folder or a single file, into `/audiobook/_import` to add
it from the web app; MP3, M4A and M4B are taken. `_import`, `_uploads` and
temporary `.replaced-*` and `.moving-*` folders belong to the server; a
replacement or move that a stop interrupted is undone at the next start.

The server owns both file folders: it renames and moves files when a book's
title or "Sort as" changes, and writes title, authors and cover into EPUBs that
are not copy-protected. The folders may be synced elsewhere, for example to an
e-reader, but nothing else should write into them.

### Syncing the folders

If you sync `/audiobook` (`AUDIOBOOK_DIR`), exclude `_uploads`, `_import`,
`.replaced-*` and `.moving-*` from your sync tool — for example, in Syncthing's
`.stignore`:

```text
/_uploads
/_import
/.replaced-*
.moving-*
```

The e-book folder holds hidden `.*.tmp` files while a file is written or
replaced; exclude `.*.tmp` there if your sync tool would pick them up.

### Permissions

The server runs as the owner of `/data`, so a host folder such as a NAS share
works without changing its permissions; `/ebook` and `/audiobook` must be
writable by the same user. A named volume, or a folder Docker creates, belongs
to the unprivileged `node` user (uid 1000). The server never runs as root.

Keep `/data` on a local disk; the file folders may be synced or network
folders.

## Backups

Back up all three volumes.

## Updating

`latest` is the newest release; to update only when you choose, put a version
such as `0.2` or `0.2.0` in place of `latest`. Run `docker compose pull` and
`docker compose up -d` to update.

### From 0.3 or earlier

The e-book folder moved. Change the mount `/library` to `/ebook` (and
`LIBRARY_DIR` to `EBOOK_DIR`), and add a mount for `/audiobook`. The container
refuses to start while something is mounted at `/library`.
