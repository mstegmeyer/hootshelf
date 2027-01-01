# Audiobooks

M4B files with chapters and audiobooks of several MP3 or M4A files, uploaded in
the browser ("Choose files" or "Choose a folder") or copied, as a folder or a
single file, to the server's
[import folder](Import-and-Export.md#the-import-folder) and picked under "From
the import folder". Files you add on a book's page go on uploading
while you look at other pages. Many at once go in
[as described below](#importing-many-audiobooks-at-once).

An audiobook in one file is stored as `<author>/<title>.m4b`, one in several
files as a folder `<author>/<title>/` with tracks such as `01 - Chapter 1.mp3`.
An admin can choose other names; see [Files and folders](Files-and-Folders.md).

![A book's page with its audiobook playing in the player bar](images/player.webp)

The player in the browser and in the phone apps keeps your place across
devices and logs your progress as you listen. It skips back and forward,
changes the speed, jumps between chapters and has a sleep timer. How far it
skips and more can be [set under Listening](Listening.md#settings). In the
browser, Space or K plays and pauses, and the arrow keys or J and L skip.

## Details from the files

However an audiobook comes in, its title, authors, year, description, genre,
cover and chapters come from the tags of its files; from files that Libation wrote
also subtitle, series, number and language. A series the library does not have
yet is created.

- The genre is one of Hootshelf's own, when the files' genres clearly point to
  one. Audible's "Historische Romane" does, "Erfolg im Beruf" does not.
- Narrators come from the narrator or composer tag, and only when the book has
  none yet.
- People named only for an introduction, foreword or afterword, as in "Jane Doe -
  introduction", are left out.
- Audible's number of the book is stored as its ISBN when it is one, unless
  another book has it.
- Audiobooks that were added before are not read again.

## Importing many audiobooks at once

Coming from Audible or Audiobookshelf? See
[Moving from Audible](Moving-from-Audible.md) first.

Copy the audiobooks into the server's
[import folder](Import-and-Export.md#the-import-folder), `/audiobook/_import`,
wait until everything is copied, and open
**Settings → Files** in the web app, then **Look through them** (admins only).
The page lists one row per audiobook:

- A folder that holds audio files is one audiobook, however deep it lies. So
  `Author/Title` and `Author/Series/Title` folders work.
- Folders named like "CD 1" or "Disc 2" belong together, to the folder above
  them.
- A single audio file directly in `_import` is one audiobook.
- When the files in one folder name different albums in their tags, each M4B
  file is an audiobook of its own. Other files have to be sorted into a folder
  per book first. Audible's ID in Libation's files tells books apart as well.
- When other books lie beside an audiobook, such as EPUB files, only a single
  audio file is taken out of the folder. An audiobook of several files has to be
  moved into a folder of its own first.

The books are described by [the files' tags](#details-from-the-files). Without
tags, a book is named after its folder or file.

Each row proposes what to do: add the audiobook to a book of the library with
the same ISBN, or with the same title and first author, otherwise add a new
book. Two kinds of books may be other ones, so their rows propose a new book and
have the one of the library to choose: one whose title only adds a volume in
brackets, such as "(Band 2)", and one that has the subtitle in its title, such
as "Emma - A Novel" for "Emma" with the subtitle "A Novel". A book that has an
audiobook already is skipped. Change any row before starting the import.

### What the files leave out

When the files name no author, description, year or cover, or no genre that
Hootshelf recognises, the row says what is missing. The button beside it asks the
[catalogues](Book-Catalogues-and-Covers.md), and "Fetch details" above the list
does so for all new books that name an ISBN or an author. They are asked for the
ISBN first, then for the title and the first author.

The catalogues mostly know printed editions, so they only fill in what is missing.
What the files say stays, and neither the ISBN nor the page count of what was
found is saved. When no result is certain, "Choose the book" lists what was found,
and you can search with other words.

The import looks up the rows you did not fetch in the same way, when it is sure of
the book. An audiobook with neither ISBN nor author is only looked up when you
press its button.

### What happens to the files

An audiobook leaves the import folder with the pictures, PDFs, notes and VTT
files from its folder. A file the library has already is noticed only while
importing, because the list reads just the tags. An audiobook whose files have
changed since, as while they are still being copied, is not added.

## Transcripts

With a transcript of an audiobook you can search for a line you remember, play
from there, and read along while you listen. Your browser can write one for you.
See [Transcripts](Transcripts.md).

## Listening on the phone

The phone apps play an audiobook in the background, from your server or from
the phone once it is downloaded; see [Listening](Listening.md).
