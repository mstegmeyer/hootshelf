# Public demo

With `DEMO=on` (boolean settings accept `on`/`true`/`1` and `off`/`false`/`0`),
every start of the server empties the instance and fills it
with a demo household: a person for each language, a library of books in all of
them (including public-domain e-books and audiobooks, most with a
[transcript](Transcripts.md)) with reading history, highlights, loans and
wishlists. A cron job restarts the container
every 4 hours, so whatever visitors do is gone by the next reset. The sign-in
pages offer the demo accounts, one tap each, and say when the demo resets.

| Account              | Role   | Language      | Password    |
| -------------------- | ------ | ------------- | ----------- |
| `mara@example.com`   | admin  | the browser's | `hootshelf` |
| `ben@example.com`    | member | English       | `hootshelf` |
| `theo@example.com`   | member | German        | `hootshelf` |
| `lea@example.com`    | member | French        | `hootshelf` |
| `lucia@example.com`  | member | Spanish       | `hootshelf` |
| `giulia@example.com` | member | Italian       | `hootshelf` |
| `sanne@example.com`  | member | Dutch         | `hootshelf` |

Visitors who pick another language see it in their own browser only.

The demo accounts can share their wishlists, so anybody can open such a link
until the next reset.

The demo accounts cannot be locked out: their password, address and role are
fixed. Uploads are capped at 20 MB per file and 1 GB for the data, e-book and
audiobook folders together.

## Compose file

On a small server, in `/opt/hootshelf-demo`:

```yaml
services:
  hootshelf:
    image: ghcr.io/mstegmeyer/hootshelf:latest
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - demo-data:/data
      - demo-library:/ebook
      - demo-audiobooks:/audiobook
    environment:
      DEMO: "on"
      BASE_URL: https://demo.example.net
      TRUST_PROXY: "1"
    restart: unless-stopped

volumes:
  demo-data:
  demo-library:
  demo-audiobooks:
```

Put an HTTPS reverse proxy (Caddy, nginx, Traefik) in front of port 3000 for
`demo.example.net`. The covers of the demo books are fetched from the public
catalogues on the first start and cached in `/data/demo-cache`, which survives
resets. If the catalogues cannot be reached, the books lack covers until a
later reset.

## Resetting every 4 hours

Add this line to the crontab of the host:

```
0 */4 * * * cd /opt/hootshelf-demo && docker compose restart hootshelf
```

## Use dedicated volumes

`DEMO=on` deletes everything in `DATA_DIR`, `EBOOK_DIR` and `AUDIOBOOK_DIR` on
every start. It only does so in folders that it filled itself, which it
recognises by a marker file, `.hootshelf-demo`. If any of them holds a library
the demo did not create, the server refuses to start and deletes nothing. Never point a demo at
the volumes of a real library, and never switch a real library to `DEMO=on`.

## The client address

Sign-ins are rate limited per client address. With `TRUST_PROXY=1` (or `on`),
the server takes that address from the last entry of `X-Forwarded-For`, so the
proxy chain must leave the visitor's address there. If something in front of
your proxy (a CDN, for example) adds another hop, set `TRUST_PROXY=2` instead
so the server reads the entry before the CDN's address; otherwise every visitor
shares one limit and a few wrong passwords lock everyone out, including App
Review.

To check it, make five quick wrong sign-ins from one network: they get refused.
At the same moment, a phone on mobile data must still be able to sign in.
