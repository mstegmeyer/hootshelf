# E-books

Upload EPUB and PDF files with "Add book", or with "Add" and then "Add e-book"
under "Copies and files" on a book's page. They are stored
as `<author>/<title>`, or under [names you choose](Files-and-Folders.md), in a
folder you can sync to an e-reader; the server keeps the names in step when a
book's details change, and writes title, authors and cover into EPUBs that are
not copy-protected. Copy-protected e-books are stored as they are. A file can
have up to 300 MB.

## Importing many e-books at once

To bring in an existing collection, copy it into the server's import folder,
`/audiobook/_import` (the same folder audiobooks are imported from), and open
**Settings → Import & export → Import e-books** in the web app (admins only). Any layout works:
loose EPUB and PDF files, folders of them, or a whole Calibre library. Hidden
files and folders that hold audio files are left out.

The page lists one row per book:

- A folder with a `metadata.opf` is a book of a Calibre library. Its EPUB and
  PDF become one book, with title, authors, ISBN, series and number, language
  and description from Calibre, and Calibre's `cover.jpg` as the cover. Other
  formats such as MOBI or AZW3 are not taken.
- Elsewhere, files of the same name (`Dune.epub`, `Dune.pdf`) are one book,
  described by the EPUB's own metadata, or named after the file.

Each row proposes what to do: add it to a book of the library with the same
ISBN, or with the same title and first author; otherwise add a new book, whose
missing details and cover are looked up by its ISBN in the catalogues. Files
the library has already, and matches that have a file of that format, are
skipped. Change any row before starting the import. The rows of a large folder
appear bit by bit, and the import can start once all of them are there.

A new book with an ISBN has a refresh button: it fetches the catalogues'
details on the spot and shows them in the row, with their cover, marked
"Catalogues". What the catalogues have nothing for keeps the file's value, and
the arrow back returns to Calibre's (or the file's) details. The import takes
what the row shows.

The books are then added one after another while the page shows how far it
is. Each file leaves the import folder once it is stored, with Calibre's files
once the whole book is; anything that fails stays there, and the page says
why. "Check again" lists what is left.

Where the files live and how to sync the folder is in
[Installation](Installation.md#your-files).

Read them in the browser or the phone apps, which log your progress as you turn
the pages; see [Reading e-books](Reading-E-books.md). E-reader apps can browse
and download them over OPDS; see [E-readers (OPDS)](E-readers-and-OPDS.md).
