# Upgrading to 2.0

Version 2.0 is not out yet. This file lists what it will break, so that you can
prepare for it: until then, all of it still works.

## E-books are imported only from the e-book folder

"Import e-books" reads `/ebook/_import` and, deprecated, `/audiobook/_import`.
2.0 reads only `/ebook/_import`.

**What to do:** copy e-books into `/ebook/_import`, and move those that still
wait in `/audiobook/_import` there. Audiobooks stay in `/audiobook/_import`. If
your e-books and audiobooks share one folder, nothing changes.

**API:** `GET /api/v1/uploads/import-batch` no longer lists items with the
`importFolder` `audiobook`, whose keys start with `/audiobook/`.
