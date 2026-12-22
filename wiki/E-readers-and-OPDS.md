# E-readers (OPDS)

Hootshelf serves the household's EPUB and PDF e-books as an OPDS 1.2
catalogue. E-reader apps such as KOReader, Thorium or Moon+ Reader can browse
and download from it. Audiobooks are not in it.

## Creating an app password

An e-reader signs in with your e-mail address and an app password, never with
your own password:

1. Open **Account** in the web app and find **E-readers (OPDS)**. It shows the
   address of the catalogue, which is your server's address followed by
   `/opds`.
2. Enter a name for the device or app, such as `KOReader`, and choose **Create
   app password**.
3. Copy the password. It is shown only once.

The section lists your app passwords with the day each was last used. **Revoke**
one when you no longer use the device.

## Adding the catalogue in KOReader

1. Open the top menu, then **Search** (the magnifying glass) and **OPDS
   catalog**, and tap **+**.
2. Fill in:
   - **Catalog name:** `Hootshelf`
   - **Catalog URL:** `https://books.example.net/opds`, or
     `http://192.168.1.20:3000/opds` at home
   - **Username:** your e-mail address in Hootshelf
   - **Password:** the app password
3. Save, and open the catalogue.

Other apps ask for the same address, username and password.

## What the catalogue offers

You can browse _Recently added_, _Authors_, _Genres_ and _My want-to-read_, the
e-books on your own reading list, or search.

An e-reader does not report how far you have read. Log it yourself with "Update
progress" (see [Reading and progress](Reading-and-Progress.md)).
