# Reverse proxy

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

Hootshelf sends a `Content-Security-Policy` header of its own. Do not remove or
replace it in the proxy: it keeps scripts inside e-books from running with the
account of whoever reads them in the browser.
