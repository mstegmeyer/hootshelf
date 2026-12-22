# <img src="apps/web/public/favicon.svg" width="40" alt="" align="top"> Hootshelf

A self-hosted library for the books in your household. One instance holds one
library shared by everyone who lives with you: which books you own and where
they stand, who borrowed what, and what each of you is reading.

<p align="center">
  <a href="https://hootshelf-demo.stegmeyer.dev"><b>Try the demo</b></a> ·
  <a href="https://github.com/mstegmeyer/hootshelf/wiki"><b>Documentation</b></a> ·
  <a href="https://github.com/mstegmeyer/hootshelf/releases/latest"><b>Latest release</b></a>
</p>

<p align="center">
  <img src="wiki/images/library.webp" width="100%" alt="The library as a grid of book covers, with filters for place, genre, reading status, format and series">
</p>

> **Young project.** It is usable, but expect breaking changes between
> versions.

## What it does

### Your books

Add a book by its ISBN: scan the barcode with the phone app or type the
number, and title, authors, cover, genre and series are looked up for you.
Know where every copy is, down to the room, shelf or box.

<p align="center">
  <img src="wiki/images/book.webp" width="70%" alt="A book's page with its copies, the reader's progress and what the rest of the household read">
  <img src="wiki/images/app-ios-library.webp" width="24%" alt="The library in the iPhone app">
</p>

### Reading and listening

Each person keeps their own reading, by page or by listening time, with a
reading list, a wishlist and statistics for each person and the whole
household.

<p align="center">
  <img src="wiki/images/reading.webp" width="70%" alt="The Reading page with the current books, the reading list and the wishlist">
  <img src="wiki/images/app-ios-reading.webp" width="24%" alt="The Reading page in the iPhone app">
</p>

### E-books and audiobooks

E-books and audiobooks stay in tidy folders you can sync to an e-reader, or
browse directly from e-reader apps over **OPDS 1.2**. Read them in the phone
apps and listen in the browser or on the phone; your place and your progress
follow you.

<p align="center">
  <img src="wiki/images/player.webp" width="70%" alt="A book's page with its audiobook playing in the player bar">
  <img src="wiki/images/app-ios-player.webp" width="24%" alt="The iPhone app's full player">
</p>

#### Adding Hootshelf in KOReader (OPDS)

Hootshelf serves your household's EPUB and PDF e-books as an OPDS 1.2 catalogue
at `/opds`, using HTTP Basic authentication with a dedicated app password:

1. Open **Account** in the Hootshelf web app and find the **E-readers (OPDS)**
   section.
2. Create a new app password (for example, `KOReader`) and copy the generated
   password — it is shown only once.
3. In KOReader, open the top menu → **Search** (magnifying glass) → **OPDS
   catalog** → **+** to add a catalog:
   - **Catalog name:** `Hootshelf`
   - **Catalog URL:** `http://<your-server>:3000/opds` (or your `https://`
     address)
   - **Username:** your Hootshelf e-mail address
   - **Password:** the app password you created
4. Save and open the catalog to browse _Recently added_, _Authors_, _Genres_,
   _My want-to-read_, or search your e-books.

### Loans and statistics

What you lent out and since when, what you borrowed from whom, and what the
household read this year.

<p align="center">
  <img src="wiki/images/loans.webp" width="49%" alt="Loans: books lent out, books borrowed and the people involved">
  <img src="wiki/images/statistics.webp" width="49%" alt="Statistics: books and pages per month, books per year and by genre">
</p>

Also: phone apps for iPhone and Android that work offline, a light and a dark
appearance, and everything in English and German.

## Quick start

In an empty folder:

```sh
curl -O https://raw.githubusercontent.com/mstegmeyer/hootshelf/main/docker-compose.yml
docker compose up -d
```

Open <http://localhost:3000>. The first visitor creates the admin account;
after that there is no public sign-up, and the admin adds household members on
the Users page.

Before you put your library into it, read
[Installation](https://github.com/mstegmeyer/hootshelf/wiki/Installation) for
where the files live, what to back up and how to update.

Rather not run a server? A paid, hosted version may follow if enough people
want one: [join the waiting list](https://stegmeyer.dev/en/hootshelf/#waitlist).

## Documentation

The [wiki](https://github.com/mstegmeyer/hootshelf/wiki) covers setting up a
server and every feature, with screenshots. To start:

- [Installation](https://github.com/mstegmeyer/hootshelf/wiki/Installation)
  and [Configuration](https://github.com/mstegmeyer/hootshelf/wiki/Configuration)
- [Getting the apps](https://github.com/mstegmeyer/hootshelf/wiki/Getting-the-Apps)
  for iPhone and Android
- [Public demo](https://github.com/mstegmeyer/hootshelf/wiki/Public-Demo):
  run your own demo that resets itself

Working on the code: [CONTRIBUTING.md](CONTRIBUTING.md).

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
