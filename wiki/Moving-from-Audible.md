# Moving from Audible

Hootshelf plays audiobooks from ordinary files. Once you have yours as M4B or
MP3 files, you copy them to your server and add them all at once.

![The page "Import audiobooks" with a list of audiobooks and what to do with each](images/import-audiobooks.webp)

## What you need

- Your audiobooks as **M4B, M4A or MP3 files without copy protection**.
  Hootshelf cannot open Audible's own AAX and AAXC files, does not sign in to
  Audible and does not remove copy protection. The law on removing it differs
  between countries, also for books you have bought, so check what applies to
  you.
- Access to the server's audiobook folder, and an admin account in Hootshelf.

## Where the files come from

People who keep their Audible library as files often use one of these programs.
Neither belongs to Hootshelf.

- [Libation](https://getlibation.com), free and open source
- [OpenAudible](https://openaudible.org), paid

Hootshelf reads subtitle, narrators, series, number in the series, language,
description and genre from the files Libation writes. Its default settings suit Hootshelf:

- **Allow Libation to fix up audiobook metadata** is on. Without it, those
  details are missing.
- Books are kept in the original audio format, as one M4B file with chapters.
  MP3 files and books split into chapters work too, but may bring fewer
  details.

Files from other programs come with the title, authors, year, cover and
chapters in their tags, some also with description and genre. The import can ask
the catalogues for [what the files leave out](Audiobooks.md#what-the-files-leave-out).

## Bringing them into Hootshelf

1. **Copy** the folder with your audiobooks into `/audiobook/_import` on the
   server. Do not make `_import` the folder Libation saves to: what Hootshelf
   imports leaves that folder, and Libation would no longer find it there.
2. Wait until everything is copied.
3. In the web app, open **Settings → Files**, then **Look through the audiobooks**.
4. Look over the list. Each row says what will happen: a new book, an audiobook
   for a book you have already, or nothing. Change what does not fit.
5. Click **Import**. Audiobooks are large, so this can take a while; keep the
   page open. You can stop at any time and go on later with "Check again".

Whatever could not be added stays in `_import`, and the page says why. How
Hootshelf tells the books in a folder apart is described under
[Audiobooks](Audiobooks.md#importing-many-audiobooks-at-once).

What you have listened to is not taken over. Mark books as read on their page,
or import your
[reading history](Import-and-Export.md#reading-history-from-goodreads-and-storygraph)
from Goodreads or StoryGraph.

## Coming from Audiobookshelf

The steps are the same: copy your Audiobookshelf library folder into `_import`.
Its layout of `Author/Title` or `Author/Series/Title` folders works as it is.
Title, authors and cover come from the files; what you changed only in
Audiobookshelf is not taken over.
