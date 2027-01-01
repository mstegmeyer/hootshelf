# Import and export

Bring along your reading history from Goodreads or StoryGraph and the e-books
and audiobooks you have as files, and take your data out as CSV files. In the
web app, all of it is under **Settings → Files**.

## Reading history from Goodreads and StoryGraph

Each household member imports their own reading history in the web app, under
**Settings → Files**. An import only adds reading entries for your
account; it never touches another member's reading and never creates physical
copies.

### Exporting from Goodreads

1. Sign in to Goodreads on the web and open **My Books**.
2. In the left sidebar under **Tools**, choose **Import and export**.
3. Click **Export Library** and download the generated CSV file.

### Exporting from StoryGraph

1. Sign in to The StoryGraph and open **Manage Account**.
2. Scroll to **Manage Your Data** and choose **Export StoryGraph Library**.
3. Wait for the export to finish and download the CSV file.

### Importing into Hootshelf

1. Open **Settings → Files**, choose **Choose the file** beside **Your reading
   history** and pick the CSV file. Hootshelf detects whether the file came from Goodreads or
   StoryGraph automatically and shows a preview without writing anything yet.
2. Books already in your household library are matched by ISBN or by title and
   first author. The others are looked up in the catalogues by themselves.
3. The preview is sorted into groups. **Ready** rows come in as they are; open
   the list to leave one out, or to say that a book matched by its title alone is
   a new one. Under **Your turn** are books that no catalogue knows (add them
   without details, one by one or all at once, or leave them out) and books that
   stand twice in the file (take one read or both). Rows that cannot be read in
   full are listed with their line and come in without that cell, rows without a
   title do not come in, and reads that are in your history already are not
   imported again.
4. Click **Import** to save the reads. You do not need to wait for the
   catalogues, and what still waits for your decision stays in the preview, which
   is kept for a day.

Shelves map to Hootshelf statuses as follows:

- `read` → **Read**
- `currently-reading` → **Reading**
- `to-read` → **Want to read**
- `did-not-finish` (StoryGraph) → **Abandoned**

Ratings are rounded to 1–5 stars (0 becomes unrated), and reviews are saved as
reading notes (up to 2,000 characters). Re-importing the same file skips reading
entries that already exist with the same book, status and finish date.

## The import folder

E-books and audiobooks you have as files go into an import folder on the
server, one for each kind. An admin then adds many books at once:

- **Import e-books** takes EPUB and PDF files and whole Calibre libraries from
  `/ebook/_import`; see [E-books](E-books.md#importing-many-e-books-at-once).
- **Import audiobooks** takes M4B, M4A and MP3 files from `/audiobook/_import`;
  see [Audiobooks](Audiobooks.md#importing-many-audiobooks-at-once), or
  [Moving from Audible](Moving-from-Audible.md) if that is where yours are.

E-books in `/audiobook/_import` are listed too, but only until version 2.0.

Wait until everything is copied before you open the page. It sorts what it finds
into what is ready, what needs your decision, what cannot be read and what is in
the library already. "Import" takes what is ready; the rest waits.

The books are added one after another while the page shows how far it is, and
the import goes on while you use other pages. What is stored leaves the import
folder; what fails stays there, and the page says why.

## Exporting

Under **Take your data out**, **Download** gives you files that any spreadsheet
opens:

- **Library**: the books of the household, one row for each copy and each
  e-book or audiobook file, with title, authors, narrators, series, ISBNs,
  genre, place, who has borrowed it and your own reading status.
- **Reading history**: your own reading, with status, start and end date,
  the last page or time you logged and whether you read it in print, as an
  e-book or as an audiobook. Ratings and notes are not in it.

The column names and the values are in English.

The files are for your own use, not a backup: they cannot be read back in. To
keep the library safe, see [Backups and updates](Backups-and-Updates.md).
