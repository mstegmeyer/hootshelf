# Reverse proxy

A reverse proxy serves Hootshelf over HTTPS, which the phone apps need outside
your home network, and browsers for
[transcribing audiobooks](Transcripts.md#transcribing-in-the-browser). Whichever
you use:

- Set `BASE_URL` to the public address.
- Set `TRUST_PROXY=1`, so that sign-ins are limited per visitor (see
  [The client address](#the-client-address)).
- Let requests of up to 16 MB through. Files are uploaded in pieces, so their
  full size does not matter.
- Do not remove or replace the `Content-Security-Policy` header that Hootshelf
  sends. It keeps scripts inside e-books from running with the account of
  whoever reads them in the browser.

In your `docker-compose.override.yml`:

```yaml
services:
  hootshelf:
    environment:
      BASE_URL: https://books.example.net
      TRUST_PROXY: "1"
```

If you also use the address in your home network, add it to `TRUSTED_ORIGINS`,
such as `http://192.168.1.20:3000`.

## Caddy

```
books.example.net {
    reverse_proxy 127.0.0.1:3000
}
```

## nginx

```nginx
server {
    listen 443 ssl;
    server_name books.example.net;

    ssl_certificate     /etc/ssl/books.example.net.pem;
    ssl_certificate_key /etc/ssl/books.example.net.key;

    # nginx allows 1 MB by default, and uploads would fail.
    client_max_body_size 16m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Traefik

Add labels in the `docker-compose.override.yml`. The entry point `websecure`
and the certificate resolver `letsencrypt` are named in your own Traefik
configuration:

```yaml
services:
  hootshelf:
    labels:
      - traefik.enable=true
      - traefik.http.routers.hootshelf.rule=Host(`books.example.net`)
      - traefik.http.routers.hootshelf.entrypoints=websecure
      - traefik.http.routers.hootshelf.tls.certresolver=letsencrypt
      - traefik.http.services.hootshelf.loadbalancer.server.port=3000
```

## The client address

Sign-in and the other account requests are rate limited per client address,
and so is what visitors of a shared wishlist do.
With `TRUST_PROXY=off` (the default), that is the address of the connection and
`X-Forwarded-For` is ignored even when `BASE_URL` is set. Behind a proxy,
everyone would then share one limit.

With `TRUST_PROXY=1` (or `on`), the server takes the client address from the
last entry of `X-Forwarded-For`; with `TRUST_PROXY=2`, from the one before it,
for two proxies such as a CDN in front of a reverse proxy. Each proxy must set
or append that header. Caddy and Traefik do it by default.

Do not expose the server directly when `TRUST_PROXY` is enabled, or clients
could choose their own address. If the proxy runs on the same computer, publish
the port as `"127.0.0.1:3000:3000"` in the `docker-compose.yml`.
