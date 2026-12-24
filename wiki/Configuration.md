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

| Variable              | Default                                  | Purpose                                                                                                                                                                       |
| --------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                | `3000`                                   | HTTP port (`1`–`65535`)                                                                                                                                                       |
| `HOST`                | unset (all interfaces)                   | Interface address to bind, such as `127.0.0.1` behind a local reverse proxy                                                                                                   |
| `TZ`                  | `UTC` in Docker                          | Time zone, such as `Europe/Berlin`, for the day of what [KOReader sends](E-readers-and-OPDS.md) and of the demo's data                                                        |
| `DATA_DIR`            | `./data` (`/data` in Docker)             | Where the database lives; keep it on a local disk                                                                                                                             |
| `EBOOK_DIR`           | `./ebook` (`/ebook` in Docker)           | Where the e-book files live; may be a synced or network folder                                                                                                                |
| `AUDIOBOOK_DIR`       | `./audiobook` (`/audiobook` in Docker)   | Where the audiobook files live; may be a synced or network folder                                                                                                             |
| `BACKUP_DIR`          | unset (`/backup` in Docker when mounted) | Where the daily [backups](Backups-and-Updates.md) go; may be a network folder. Without it there are none                                                                      |
| `BACKUP_KEEP_DAILY`   | `3`                                      | How many of the newest backups are kept (at least `1`)                                                                                                                        |
| `BACKUP_KEEP_WEEKLY`  | `4`                                      | For how many weeks the newest backup of the week is kept (`0` for none)                                                                                                       |
| `BACKUP_KEEP_MONTHLY` | `6`                                      | For how many months the newest backup of the month is kept (`0` for none)                                                                                                     |
| `AUTH_SECRET`         | generated into `DATA_DIR`                | Signs sessions (at least 32 characters when set)                                                                                                                              |
| `BASE_URL`            | unset                                    | Public `http://` or `https://` address, such as `https://books.example.net`. Set it behind an HTTPS reverse proxy; then only that address is accepted and cookies are secure. |
| `TRUSTED_ORIGINS`     | unset                                    | Comma-separated extra `http://` or `https://` origins accepted alongside `BASE_URL`, e.g. for households reaching the server over both LAN and an external proxy              |
| `TRUST_PROXY`         | `off`                                    | Reverse-proxy hops to trust for `X-Forwarded-For`: `off`/`false`/`0` (ignore it), `on`/`true`/`1` (1 hop), or a positive integer `N` (`N` hops from the right)                |
| `BUY_LINK`            | `on`                                     | Whether wishlist books show a buy link, also on a shared wishlist (`on`/`true`/`1` or `off`/`false`/`0`)                                                                      |
| `DEMO`                | `off`                                    | Turns the instance into a [public demo](Public-Demo.md) that empties itself on every start                                                                                    |

Boolean settings (`BUY_LINK`, `DEMO`) accept `on`/`true`/`1` and `off`/`false`/`0` (case-insensitive) and refuse other values on startup.

More settings: [Reverse proxy](Reverse-Proxy.md) and
[Book catalogues and covers](Book-Catalogues-and-Covers.md) (catalogue order,
on/off switches, the Google Books API key and DNB covers can also be managed
by admins in the web app under **Settings → Book catalogues**; environment
variables take precedence when set).
