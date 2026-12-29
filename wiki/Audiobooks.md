# Audiobooks

M4B files with chapters and audiobooks of several MP3 or M4A files, uploaded in
the browser ("Choose files" or "Choose a folder") or copied, as a folder or a
single file, to the server's
[import folder](Import-and-Export.md#the-import-folder) and picked under "From
the import folder". Many at once go in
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

## Importing many audiobooks at once

Coming from Audible or Audiobookshelf? See
[Moving from Audible](Moving-from-Audible.md) first.

Copy the audiobooks into the server's
[import folder](Import-and-Export.md#the-import-folder), `/audiobook/_import`,
wait until everything is copied, and open
**Settings → Import & export → Import audiobooks** in the web app (admins only).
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

Title, authors, year, cover and chapters come from the files' tags; from files
that Libation wrote also subtitle, series, number and language. Narrators come
from the narrator or composer tag, and only when the book has none yet.
Audiobooks that were added before are not read again. Without tags, the book is
named after its folder or file.

Each row proposes what to do: add the audiobook to a book of the library with
the same title and first author, otherwise add a new book. A title that only
adds a volume in brackets, such as "(Band 2)", may be another book, so its row
proposes a new one and has the other to choose. A book that has an
audiobook already is skipped. Change any row before starting the import.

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
