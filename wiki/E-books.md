# E-books

Upload EPUB and PDF files with "Add book", or with "Add" and then "Add e-book"
under "Copies and files" on a book's page. They are stored
as `<author>/<title>`, or under [names you choose](Files-and-Folders.md), in a
folder you can sync to an e-reader; the server keeps the names in step when a
book's details change, and writes title, authors and cover into EPUBs that are
not copy-protected. Copy-protected e-books are stored as they are. A file can
have up to 300 MB.

A file you add on a book's page goes on uploading while you look at other pages.
Closing or reloading the tab stops it; choose the same file again to continue.

## Importing many e-books at once

To bring in an existing collection, copy it into the server's
[import folder](Import-and-Export.md#the-import-folder), `/ebook/_import`,
and open **Settings → Files** in the web app, then **Look through them** (admins
only). Any layout works: loose EPUB and PDF files, folders of them, or a whole
Calibre library. Hidden files and folders that hold audio files are left out.

The page lists one row per book:

- A folder with a `metadata.opf` is a book of a Calibre library. Its EPUB and
  PDF become one book, with title, authors, ISBN, series and number, language,
  description and genre from Calibre, and Calibre's `cover.jpg` as the cover.
  Other formats such as MOBI or AZW3 are not taken.
- Elsewhere, files of the same name (`Dune.epub`, `Dune.pdf`) are one book,
  described by the EPUB's own metadata, or named after the file.

The genre is one of Hootshelf's own, when Calibre's tags or the EPUB's subjects
clearly point to one: "Historical Fiction" does, "Dragons" does not. Then the
catalogues are asked, as for the other details.

Each row proposes what to do: add it to a book of the library with the same
ISBN, unless both its title and its authors differ, or with the same title and
first author; otherwise add a new book, whose missing details and cover are
looked up in the catalogues. "The Mistake (Off-Campus Book 2)" goes to "The
Mistake", but "One Piece (Band 2)" may be another volume of "One Piece": the row
proposes a new book and has the other one to choose, as it does for a book that
has the subtitle in its title ("Emma - A Novel"). Files the library has already,
and matches that have a file of that format, are skipped. Change any row before
starting the import. The rows of a large folder appear bit by bit, and the import
can start once all of them are there.

### Details from the catalogues

A new book has a refresh button, and "Fetch details" above the list does the
same for all new books that name an ISBN or an author, one after another. The
catalogues are asked for:

1. the ISBN in the book's metadata;
2. an ISBN printed in the text of an EPUB, if the catalogue's title fits, since
   books also name the ISBNs of others. It is saved with the book;
3. the title and the first author. Additions such as "(German Edition)" or
   "Off Campus 02 -" and the order of "Kennedy, Elle" do not matter.

What an ISBN leads to is shown in the row, marked "Catalogues"; what the
catalogues have nothing for keeps the file's value. A book found by title and
author may be another edition, so it only adds what the file leaves out, and
neither its ISBN nor its page count is saved.

An ISBN whose book has both another title and another author than the file is
taken for a wrong one: the row names that book, and the search by title and
author decides. When it finds the book, the wrong ISBN is not saved.

"Choose another" is there for every book that was fetched; "Choose the book"
stands there when no result is certain or none was found. Both search for the
title and the author, and you can enter other words or the right ISBN. The
edition you pick replaces the file's details, its ISBN included.

The pencil on a fetched book's cover lists the covers of all its editions that
the catalogues have. The arrow back returns to Calibre's (or the file's)
details.

The import takes what the row shows. It looks up the rows you did not fetch in
the same way, but only fills in what their files leave out, and only when it is
sure of the book. A book with neither ISBN nor author, such as a PDF known by its
file name, is only looked up when you press its refresh button.

Calibre's own files leave the import folder with the last file of their book.

Where the files live and how to sync the folder is in
[Installation](Installation.md#your-files).

Read them in the browser or the phone apps, which log your progress as you turn
the pages; see [Reading e-books](Reading-E-books.md). E-reader apps can browse
and download them over OPDS; see [E-readers (OPDS)](E-readers-and-OPDS.md).
