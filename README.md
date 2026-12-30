# <img src="apps/web/public/favicon.svg" width="40" alt="" align="top"> Hootshelf

A self-hosted library for the books in your household. One instance holds one
library shared by everyone who lives with you: which books you own and where
they stand, who borrowed what, and what each of you is reading.

<p align="center">
  <a href="https://demo.hootshelf.com"><b>Try the demo</b></a> ·
  <a href="https://github.com/mstegmeyer/hootshelf/wiki"><b>Documentation</b></a> ·
  <a href="https://github.com/mstegmeyer/hootshelf/releases/latest"><b>Latest release</b></a>
</p>

<p align="center">
  <img src="wiki/images/library.webp" width="100%" alt="The library as a grid of book covers, with filters for place, genre, reading status and format">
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
reading list, a wishlist, a goal for the year and statistics for each person and
the whole household. Bring your history along from Goodreads or StoryGraph.

<p align="center">
  <img src="wiki/images/reading.webp" width="70%" alt="The Reading page with the current books, the reading list and the wishlist">
  <img src="wiki/images/app-ios-reading.webp" width="24%" alt="The Reading page in the iPhone app">
</p>

### E-books and audiobooks

E-books and audiobooks stay in tidy folders you can sync to an e-reader. Read
and listen in the browser or the phone apps; your place and your progress follow
you. KOReader and other e-reader apps
[browse the e-books over OPDS](https://github.com/mstegmeyer/hootshelf/wiki/E-readers-and-OPDS),
and a whole Calibre library can be imported at once.

Your browser can write the
[transcript of an audiobook](https://github.com/mstegmeyer/hootshelf/wiki/Transcripts),
and the audio goes to no other service. Then you can search for a line you
remember, play from there, and read along while you listen.

<p align="center">
  <img src="wiki/images/player.webp" width="70%" alt="A book's page with its audiobook playing in the player bar">
  <img src="wiki/images/app-ios-player.webp" width="24%" alt="The iPhone app's full player">
</p>

### Loans and statistics

What you lent out and since when, what you borrowed from whom, and what the
household read this year.

<p align="center">
  <img src="wiki/images/loans.webp" width="49%" alt="Loans: books lent out, books borrowed and the people involved">
  <img src="wiki/images/statistics.webp" width="49%" alt="Statistics: books and pages per month, books per year and by genre">
</p>

Also: phone apps for iPhone and Android that work offline, a light and a dark
appearance, CSV export, and everything in English, German, French, Spanish,
Italian and Dutch. An
[AI assistant or a script](https://github.com/mstegmeyer/hootshelf/wiki/Assistants-and-Scripts)
can use the library with a key of your own.

**Get the apps:**
[iPhone and iPad](https://testflight.apple.com/join/jmqJgxcK), a public beta on
TestFlight until the app is in the App Store, and
[Android](https://github.com/mstegmeyer/hootshelf/releases/latest), an APK in
each release.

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
want one: [join the waiting list](https://hootshelf.com/#waitlist).

## Documentation

The [wiki](https://github.com/mstegmeyer/hootshelf/wiki) covers setting up a
server and every feature, with screenshots. To start:

- [Installation](https://github.com/mstegmeyer/hootshelf/wiki/Installation)
  and [Configuration](https://github.com/mstegmeyer/hootshelf/wiki/Configuration)
- [Getting the apps](https://github.com/mstegmeyer/hootshelf/wiki/Getting-the-Apps)
  for iPhone and Android
- [Troubleshooting](https://github.com/mstegmeyer/hootshelf/wiki/Troubleshooting)
- [Public demo](https://github.com/mstegmeyer/hootshelf/wiki/Public-Demo):
  run your own demo that resets itself

Working on the code: [CONTRIBUTING.md](CONTRIBUTING.md).

## How AI is used

Hootshelf is made by one person working with Claude, an AI model. I decide what
it does and how it behaves, and I approve the design of larger features before
they are built. Claude writes nearly all of the code, tests, documentation and
translations.

Claude also reviews the code, and I read the important changes myself. A change
has to pass automated checks before it is merged, from single functions to whole
tasks in a real browser. I use Hootshelf for my own books, so I run into its
mistakes too.

No native speaker has checked the French, Spanish, Italian and Dutch texts. If
something sounds wrong or does not work, please
[open an issue](https://github.com/mstegmeyer/hootshelf/issues). Report security
problems [in private](SECURITY.md).

By area: design about half and half; code, tests, documentation and build setup
generated by AI under my direction; review mostly by AI.

Inside Hootshelf, AI does one thing, and only if you start it: a speech model
writes the transcript of an audiobook. It runs in your browser, and the audio
goes to no other service.

## Support

Hootshelf is free. If it is useful to you, you can support its development
through [GitHub Sponsors](https://github.com/sponsors/mstegmeyer) or with a
tip in the phone apps, under More > "Support Hootshelf".

A book on your wishlist links to a page on hootshelf.com with links to several
bookshops; purchases through some of them earn the developer a commission.
`BUY_LINK=off` removes the link.

## Licence

[GNU Affero General Public License v3.0](LICENSE), with an
[additional permission](LICENSE-EXCEPTION.md) for Google's Android libraries
and app stores.

Hootshelf is built with software by others, listed with its licences in
[THIRD-PARTY.md](THIRD-PARTY.md). Transcribing audiobooks in the browser uses
speech models by Cohere, see [who made it](wiki/Transcripts.md#who-made-it).
