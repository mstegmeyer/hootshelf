# A tour of Hootshelf

Hootshelf runs in the browser and as a native app for iPhone and Android. The
screenshots show a made-up household (the same one as the [demo](demo.md));
the book covers belong to their publishers.

## The library

Every book the household owns, as a grid of covers or a list. Filter by
place, genre, reading status, format and series, or search. The filters offer
only what you have, with the number of books for each.
Places can be nested as deep as you like (room, shelf, box), and a book can have several
copies in different places and formats.

<p align="center">
  <img src="screenshots/library.webp" width="100%" alt="The library as a grid of book covers, with filters for place, genre, reading status, format and series">
</p>

On an iPad, an Android tablet or an unfolded foldable, the app shows the chosen
book beside the list.

<p align="center">
  <img src="screenshots/app-ios-library.webp" width="24%" alt="The library in the iPhone app">
  <img src="screenshots/app-android-library.webp" width="24%" alt="The library in the Android app">
</p>

> **TODO screenshot** `app-ipad-library.webp`: the iPad app in landscape, the
> library on the left and Dune's page beside it.

## Adding books

Type an ISBN or scan the barcode with the phone app. Title, authors, cover,
genre, binding and series come from Open Library and the Deutsche
Nationalbibliothek, and from Google Books if you set an API key (see
[Configuration](configuration.md#book-catalogues-and-covers)). A book without
a cover offers "Look for a cover" on its page. An unknown ISBN scanned offline
waits on a "To add" list.

<p align="center">
  <img src="screenshots/phone-add.webp" width="24%" alt="Adding a book by its ISBN on a phone, with genre and format filled in">
</p>

> **TODO screenshot** `app-ios-scan.webp`: the iPhone app's scanner on a
> book's barcode, with the found book shown below it.

## A book's page

Its copies and where they are, its files, your reading and what the rest of the
household made of it. Books that belong together are grouped into a series.

<p align="center">
  <img src="screenshots/book.webp" width="100%" alt="A book's page with its copies, the reader's progress and what the rest of the household read">
</p>

<p align="center">
  <img src="screenshots/app-ios-book.webp" width="24%" alt="A book's page in the iPhone app">
  <img src="screenshots/app-android-book.webp" width="24%" alt="A book's page in the Android app">
</p>

> **TODO screenshot** `series.webp` (web, desktop): a book's page of a book in
> a series, with the series and its other books in view.

## Reading

Each person keeps their own reading: want to read, reading, read or abandoned,
with progress by page or by listening time. Books you read but do not own
count too. The Reading page shows what you are reading now, your reading list
and your wishlist.

<p align="center">
  <img src="screenshots/reading.webp" width="100%" alt="The reading page with the current books, the reading list and the wishlist">
</p>

<p align="center">
  <img src="screenshots/app-ios-reading.webp" width="24%" alt="The reading page in the iPhone app">
  <img src="screenshots/app-android-progress.webp" width="24%" alt="Logging reading progress in the Android app">
</p>

## Statistics

Books, pages and listening per year, for each person and the whole household.

<p align="center">
  <img src="screenshots/statistics.webp" width="100%" alt="Statistics: books and pages per month, books per year and by genre">
</p>

<p align="center">
  <img src="screenshots/app-ios-statistics.webp" width="24%" alt="Statistics in the iPhone app">
</p>

## Loans

Who has which of your books and since when, and what you borrowed from whom.
Long loans stand out.

<p align="center">
  <img src="screenshots/loans.webp" width="100%" alt="Loans: books lent out, books borrowed and the people involved">
</p>

<p align="center">
  <img src="screenshots/app-android-loans.webp" width="24%" alt="Loans in the Android app">
</p>

## E-books

Upload EPUB and PDF files. They are stored as `<author>/<title>` in a folder
you can sync to an e-reader; the server keeps the names in step when a book's
title changes, and writes title, authors and cover into EPUBs that are not
copy-protected. The phone apps download e-books and open them in their own
reader, which logs your progress as you turn the pages.

> **TODO screenshot** `app-ios-reader.webp`: an EPUB open in the iPhone app's
> reader, with its controls shown.

## Audiobooks

M4B files with chapters and audiobooks of several MP3 or M4A files, uploaded
in the browser or copied to a folder on the server. The player in the browser
and in the phone apps keeps your place across devices and logs your progress
as you listen; the phone apps download an audiobook and play it in the
background.

> **TODO screenshot** `player.webp` (web, desktop): a book's page with its
> audiobook playing in the player bar, chapters in view.

> **TODO screenshot** `app-ios-player.webp`: the iPhone app's full player,
> with the cover, the chapter and the controls.

## Offline in the phone apps

The apps keep a copy of the whole library on the phone, so you can read and
search it without a connection. Reading status, progress, finishing a book,
lending and returning work offline too: they wait on the phone and are sent
once the server can be reached again. Everything else needs the server.

## Light and dark, English and German

The web app has a dark appearance: it follows the device's, or you choose
light or dark yourself. Everything is in
English and German, in the browser and in the phone apps.

> **TODO screenshot** `library-dark.webp` (web, desktop): the library in the
> dark appearance, framed like `library.webp`.

## Getting the apps

See [Phone apps](phone-apps.md).
