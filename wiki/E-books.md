# E-books

Drop EPUB and PDF files on any page, choose them with "Upload files" or "Upload
a folder" in **Find or add**, or add one with "Add" and then "An e-book" under
"Copies and files" on a book's page. A dropped or chosen file opens a card with
the book it belongs to; you can choose another one, and several files follow one
another. Only admins can upload. E-books are stored
as `<author>/<title>`, or under [names you choose](Files-and-Folders.md), in a
folder you can sync to an e-reader; the server keeps the names in step when a
book's details change, and writes title, authors and cover into EPUBs that are
not copy-protected. Copy-protected e-books are stored as they are. A file can
have up to 300 MB.

A file goes on uploading while you look at other pages.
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

The page sorts the books by what there is to do:

- **Ready:** nothing to do. A book whose ISBN, or title and first author, match
  a book of the library is added to it; any other becomes a new book. "Show the
  list" lets you leave one out, fetch or drop the catalogues' details, or choose
  another edition or cover.
- **Needs a decision:** the catalogues are not sure which book it is, the
  library has a book that may or may not be it ("One Piece (Band 2)" beside "One
  Piece"), or that book has a file of this format already. One press on the
  right answer makes it ready, and "Undo" takes it back.
- **Cannot be read**, with the reason, and **in the library already**.

"Import" takes what is ready, never what still needs a decision. You do not have
to wait for the catalogues: a book they have not answered for within ten seconds
is sent as it is, and the server looks it up as it adds it. An edition you picked
is never replaced that way: without an answer for it, the book stays in the
folder, and the page says why. The import goes on while you use other
pages, and your decisions are kept until you reload.

### Details from the catalogues

The catalogues are asked about all new books that name an ISBN or an author, one
after another, for:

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
stands there when none was found. Both search for the title and the author, and
you can enter other words or the right ISBN. The edition you pick replaces the
file's details, its ISBN included. When the catalogues are not sure, their
finds are the answers to choose from under "Needs a decision".

The pencil on a fetched book's cover lists the covers of all its editions that
the catalogues have. The arrow back returns to Calibre's (or the file's)
details.

A book with neither ISBN nor author, such as a PDF known by its file name, is
only looked up when you press its refresh button.

Calibre's own files leave the import folder with the last file of their book.

Where the files live and how to sync the folder is in
[Installation](Installation.md#your-files).

Read them in the browser or the phone apps, which log your progress as you turn
the pages; see [Reading e-books](Reading-E-books.md). E-reader apps can browse
and download them over OPDS; see [E-readers (OPDS)](E-readers-and-OPDS.md).
