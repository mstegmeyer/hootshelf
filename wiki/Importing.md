# Importing

Hootshelf can import your reading history from Goodreads or StoryGraph, as well
as batches of e-books and audiobooks from the server's import folder.

## Reading history from Goodreads and StoryGraph

Each household member imports their own reading history in the web app, under
**Settings → Import & export**. An import only adds reading entries for your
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

1. Open **Settings → Import & export → Import reading history** and choose the
   CSV file. Hootshelf detects whether the file came from Goodreads or
   StoryGraph automatically and shows a preview without writing anything yet.
2. Books already in your household library are matched by ISBN or by title and
   first author. For unmatched books, you can optionally click **Look up in
   catalogues** to fetch details and covers in batches; large exports can be
   paused and resumed.
3. Filter the preview by **Matched**, **Looked up**, **Not found**, or
   **Already imported**, and adjust the action for any row (**Match**,
   **Add book (not owned)**, or **Skip**).
4. Click **Import** to save the entries.

Shelves map to Hootshelf statuses as follows:

- `read` → **Read**
- `currently-reading` → **Reading**
- `to-read` → **Want to read**
- `did-not-finish` (StoryGraph) → **Abandoned**

Ratings are rounded to 1–5 stars (0 becomes unrated), and reviews are saved as
reading notes (up to 2,000 characters). Re-importing the same file skips reading
entries that already exist with the same book, status and finish date.

## E-books and Calibre libraries

Admins can also import batches of EPUB and PDF files (including Calibre
libraries) from the server's `_import` folder; see [E-books](E-books.md).

## Audiobooks

Admins can import many audiobooks at once from the same folder; see
[Audiobooks](Audiobooks.md#importing-many-audiobooks-at-once), or
[Moving from Audible](Moving-from-Audible.md) if that is where yours are.
