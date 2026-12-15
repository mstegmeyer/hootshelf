# Configuration

The server is configured through environment variables. With Docker Compose,
put your own settings in a `docker-compose.override.yml` next to the example.
Compose merges it in, and git ignores it:

```yaml
services:
  hootshelf:
    environment:
      GOOGLE_BOOKS_API_KEY: your-key
```

## Settings

| Variable          | Default                                | Purpose                                                                                                                                                                       |
| ----------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`            | `3000`                                 | HTTP port (`1`–`65535`)                                                                                                                                                       |
| `HOST`            | unset (all interfaces)                 | Interface address to bind, such as `127.0.0.1` behind a local reverse proxy                                                                                                   |
| `DATA_DIR`        | `./data` (`/data` in Docker)           | Where the database lives; keep it on a local disk                                                                                                                             |
| `EBOOK_DIR`       | `./ebook` (`/ebook` in Docker)         | Where the e-book files live; may be a synced or network folder                                                                                                                |
| `AUDIOBOOK_DIR`   | `./audiobook` (`/audiobook` in Docker) | Where the audiobook files live; may be a synced or network folder                                                                                                             |
| `AUTH_SECRET`     | generated into `DATA_DIR`              | Signs sessions (at least 32 characters when set)                                                                                                                              |
| `BASE_URL`        | unset                                  | Public `http://` or `https://` address, such as `https://books.example.net`. Set it behind an HTTPS reverse proxy; then only that address is accepted and cookies are secure. |
| `TRUSTED_ORIGINS` | unset                                  | Comma-separated extra `http://` or `https://` origins accepted alongside `BASE_URL`, e.g. for households reaching the server over both LAN and an external proxy              |
| `TRUST_PROXY`     | `off`                                  | Reverse-proxy hops to trust for `X-Forwarded-For`: `off`/`false`/`0` (ignore it), `on`/`true`/`1` (1 hop), or a positive integer `N` (`N` hops from the right)                |
| `BUY_LINK`        | `on`                                   | Whether wishlist books show a buy link (`on`/`true`/`1` or `off`/`false`/`0`)                                                                                                 |
| `DEMO`            | `off`                                  | Turns the instance into a [public demo](demo.md) that empties itself on every start                                                                                           |

Boolean settings (`BUY_LINK`, `DEMO`) accept `on`/`true`/`1` and `off`/`false`/`0` (case-insensitive) and refuse other values on startup.

## Behind a reverse proxy

Set `BASE_URL` to the public address. Sign-in and the other account requests
are rate limited per client address. With `TRUST_PROXY=off` (the default),
that is the address of the connection and `X-Forwarded-For` is ignored even
when `BASE_URL` is set. Set `TRUST_PROXY=1` (or `on`) behind a reverse proxy
so the server takes the client address from the last entry of
`X-Forwarded-For`, or `TRUST_PROXY=2` behind two proxies (such as a CDN in
front of a reverse proxy). Each proxy must set or append that header (nginx:
`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`; Caddy and
Traefik do it by default). Do not expose the server directly when
`TRUST_PROXY` is enabled, or clients could choose their own address.

## Book catalogues and covers

Book metadata is looked up in Open Library and the catalogue of the Deutsche
Nationalbibliothek. Google Books needs an API key and is only asked when one is
set. The base URLs exist so tests can point the server at a local stub.

The cover comes from the first source that has one, in the order the sources
are asked: the DNB first for ISBNs starting with 978-3, Open Library first for
all others. When no source has a cover for the edition, the cover of another
edition of the same work on Open Library is taken. A book without a cover
offers "Look for a cover" on its page, which runs the same lookup for its
ISBNs.

The DNB has covers for most German books, but the server does not ask for them
unless you set `DNB_COVERS_URL` to `https://portal.dnb.de/opac/mvb/cover`.
The DNB [shows these covers](https://www.dnb.de/EN/catalogueimage) in its own
catalogue through the cover service of the VLB, under an agreement for
libraries, and refers anyone who wants to re-use them to the VLB. Whether your
use is covered is for you to decide. When it is set, a lookup shows no preview
of such a cover, because the service does not answer browsers; the cover
appears once the book is added.

| Variable                  | Default                           | Purpose                      |
| ------------------------- | --------------------------------- | ---------------------------- |
| `GOOGLE_BOOKS_API_KEY`    | unset                             | Enables Google Books lookups |
| `OPEN_LIBRARY_URL`        | `https://openlibrary.org`         | Open Library base URL        |
| `OPEN_LIBRARY_COVERS_URL` | `https://covers.openlibrary.org`  | Open Library cover images    |
| `GOOGLE_BOOKS_URL`        | `https://www.googleapis.com`      | Google Books base URL        |
| `DNB_SRU_URL`             | `https://services.dnb.de/sru/dnb` | DNB SRU catalogue endpoint   |
| `DNB_COVERS_URL`          | unset                             | Enables DNB cover images     |
