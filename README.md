# <img src="apps/web/public/favicon.svg" width="40" alt="" align="top"> Hootshelf

A self-hosted library for the books in your household. One instance holds one
library shared by everyone who lives with you: which books you own and where
they stand, who borrowed what, and what each of you is reading.

<p align="center">
  <img src="docs/screenshots/library.webp" width="100%" alt="The library as a grid of book covers, with filters for place, format, availability, reading status and genre">
</p>

- **Add a book by its ISBN.** Scan the barcode with the phone app or type the
  number; title, authors, cover and genre are looked up for you.
- **Know where every copy is**, down to the room, shelf or box.
- **Track reading per person**, by page or by listening time, with statistics
  for each person and the whole household.
- **Keep track of loans**: what you lent out and what you borrowed.
- **Keep e-books and audiobooks** in tidy folders, and listen in the browser or
  the phone apps.
- **Phone apps for iPhone and Android** that work offline.
- **English and German.**

See the [tour](docs/features.md) for screenshots and the details.

> **Young project.** It is usable, but expect breaking changes between
> versions.

## Quick start

In an empty folder:

```sh
curl -O https://raw.githubusercontent.com/mstegmeyer/hootshelf/main/docker-compose.yml
docker compose up -d
```

Open <http://localhost:3000>. The first visitor creates the admin account;
after that there is no public sign-up, and the admin adds household members on
the Users page.

Before you put your library into it, read [Installation](docs/installation.md)
for where the files live, what to back up and how to update.

## Documentation

| Page                                   | What's in it                                                            |
| -------------------------------------- | ----------------------------------------------------------------------- |
| [Tour](docs/features.md)               | What Hootshelf does, with screenshots of the web app and the phone apps |
| [Installation](docs/installation.md)   | Docker, volumes, syncing the file folders, backups and updates          |
| [Configuration](docs/configuration.md) | Settings, running behind a reverse proxy, book catalogues and covers    |
| [Phone apps](docs/phone-apps.md)       | Getting the iPhone and Android apps and connecting them to the server   |
| [Running a public demo](docs/demo.md)  | A demo instance that resets itself                                      |
| [Development](docs/development.md)     | Working on the code, tests, project structure and releases              |

## Support

Hootshelf is free. If it is useful to you, you can support its development
through [GitHub Sponsors](https://github.com/sponsors/mstegmeyer) or with a
tip in the iOS and Android apps, under "Support Hootshelf" in the account
menu.

A book on your wishlist links to a page on stegmeyer.dev with links to several
bookshops; purchases through some of them earn the developer a commission.
`BUY_LINK=off` removes the link.

## Licence

[GNU Affero General Public License v3.0](LICENSE).
