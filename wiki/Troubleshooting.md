# Troubleshooting

The server writes what goes wrong to its log. In the folder of your
`docker-compose.yml`:

```sh
docker compose ps
docker compose logs --tail 100 hootshelf
```

## The server does not start

The last lines of the log say why. The usual reasons:

- **"Directory … is not writable by …"**: `/data`, `/ebook` and `/audiobook`
  must be writable by the same user, the owner of `/data`. See
  [Permissions](Installation.md#permissions). For `/backup`, see
  [Backups](Backups-and-Updates.md#backups).
- **"E-books moved from /library to /ebook"**: see
  [From 0.3 or earlier](Backups-and-Updates.md#from-03-or-earlier).
- **A setting is refused**, such as "BASE_URL must be a valid http:// or
  https:// URL": correct the value; see [Configuration](Configuration.md).
- **An update of the database failed**: the library is as it was. See
  [Going back to an older version](Backups-and-Updates.md#going-back-to-an-older-version).

## Uploads fail behind a reverse proxy

If small covers upload but e-books and audiobooks fail, the proxy limits the
size of a request. nginx allows 1 MB unless you set `client_max_body_size`; see
[Reverse proxy](Reverse-Proxy.md#nginx).

## Signing in fails behind a reverse proxy

- With `BASE_URL` set, only that address is accepted. Add every other address
  you use, such as the one in your home network, to `TRUSTED_ORIGINS`.
- If one person's wrong passwords lock everyone out, the server takes the proxy
  for the only visitor. Set `TRUST_PROXY`; see
  [Reverse proxy](Reverse-Proxy.md).

## Sharing a wishlist or looking up books is refused

A reverse proxy that changes the `Host` header, over plain HTTP and without
`BASE_URL`, makes the server take the web app for another site. Sharing a
wishlist link, looking up books and removing things then fail. Pass the `Host`
header on, or set `BASE_URL`; see [Reverse proxy](Reverse-Proxy.md).

## Somebody forgot their password

An admin sets a new one on the Users page. If no admin can sign in either, set
one on the server with the `reset-password` command; see
[Household members](Household-Members.md#forgotten-passwords).

## The phone app does not find the server

- `localhost` only works on the computer itself. Use the address that other
  devices reach the server at, such as `http://192.168.1.20:3000`.
- Outside your home network the app needs HTTPS. See
  [Connecting to your server](Connecting-to-Your-Server.md).
- "Update the server" or "Update the app" means that the two versions do not
  fit together. Update the one it names.

## A book has no cover or is not found

An admin can test each catalogue under **Settings → Book catalogues** in the
web app. For German books, turning on DNB covers there helps. See
[Book catalogues and covers](Book-Catalogues-and-Covers.md).

## A file is missing from the library folder

The book's page says so when a file was moved or deleted outside Hootshelf. Put
the file back in its place, or remove it from the book. Only the server should
change these folders; see [Your files](Installation.md#your-files).

## An audiobook cannot be transcribed

The **Transcript** dialog says what is wrong. What you can do:

- **It needs an HTTPS connection**: browsers let only pages with an HTTPS address
  use the graphics chip. See [Reverse proxy](Reverse-Proxy.md).
- **The graphics chip cannot run the speech model**: try a current version of
  Chrome, Safari or Firefox, or another device. You can also
  [make the transcript yourself](Transcripts.md#making-a-transcript-yourself).
- **The speech model could not be loaded**: the browser downloads it from
  `huggingface.co` and `hf.co`. If the internet connection works, look for
  something that blocks these addresses, such as a filter in your network or a
  browser extension.
- **It stopped early**: open the dialog again and choose **Continue**. What was
  done is saved. If it happens again, close other programs, as the model with the
  best quality needs about 4 GB of memory, or start anew with the small one.
- **It stands still**: the device sleeps, or the tab is hidden in Safari or on a
  phone. It goes on when you return to it.

## Hootshelf does not appear in Android Auto

See [Android Auto and the GitHub APK](Listening.md#android-auto-and-the-github-apk).

## Still stuck?

[Open an issue](https://github.com/mstegmeyer/hootshelf/issues) with the version
you run and the lines of the log. Leave out addresses and names you do not want
to be public. Report a security problem
[in private](https://github.com/mstegmeyer/hootshelf/security/advisories/new)
instead.
