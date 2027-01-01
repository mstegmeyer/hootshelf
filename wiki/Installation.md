# Installation

## What you need

- A computer that is always on, such as a small server or a NAS, with an x86 or
  64-bit ARM processor.
- Docker with Docker Compose.
- Space for your e-books and audiobooks, and a local disk for the database.
- For the phone apps outside your home network, an address with HTTPS; see
  [Reverse proxy](Reverse-Proxy.md).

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
**Settings → Household** (see [Household members](Household-Members.md)).

Your own settings go in a `docker-compose.override.yml`; see
[Configuration](Configuration.md).

## Your files

The container has three volumes:

| Volume       | Holds                                                              |
| ------------ | ------------------------------------------------------------------ |
| `/data`      | The database `library.db`, covers and the auth secret              |
| `/ebook`     | E-book files, as `<author>/<title>.epub` (or `.pdf`)               |
| `/audiobook` | Audiobooks, as `<author>/<title>.m4b`, or a folder with the tracks |

A folder mounted at `/backup` turns on
[daily backups](Backups-and-Updates.md#backups).

The author is written surname first, as the book's "Sort as" value. An
audiobook in one file lies in the author's folder; one in several files has a
folder `<author>/<title>/` with tracks such as `01 - Chapter 1.mp3`. These are
the default names; an admin can choose others, see
[Files and folders](Files-and-Folders.md).

To add e-books and audiobooks you have already, copy them into
`/ebook/_import` and `/audiobook/_import`, the
[import folders](Import-and-Export.md#the-import-folder). `_import`, `_uploads`
and temporary `.replaced-*` and `.moving-*` folders belong to the server; a
replacement or move that a stop interrupted is undone at the next start, which
also removes empty folders.

The server owns both file folders: it renames and moves files when a book's
title, "Sort as" or another detail in their names changes, and writes title,
authors and cover into EPUBs that are not copy-protected. The folders may be
synced elsewhere, for example to an e-reader, but nothing else should write
into them.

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

If you sync `/ebook` (`EBOOK_DIR`), exclude `_import` there. It also holds
hidden `.*.tmp` files while a file is written or replaced; exclude `.*.tmp` too
if your sync tool would pick them up.

### Permissions

The server runs as the owner of `/data`, so a host folder such as a NAS share
works without changing its permissions; `/ebook` and `/audiobook` must be
writable by the same user. A named volume, or a folder Docker creates, belongs
to the unprivileged `node` user (uid 1000). The server never runs as root.

Keep `/data` on a local disk; the file folders may be synced or network
folders.

Next: [Configuration](Configuration.md), and what to back up in
[Backups and updates](Backups-and-Updates.md). If something does not work, see
[Troubleshooting](Troubleshooting.md).
