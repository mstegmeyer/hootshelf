# E-readers (OPDS)

Hootshelf serves the household's EPUB and PDF e-books as an OPDS 1.2
catalogue. E-reader apps such as KOReader, Thorium or Moon+ Reader can browse
and download from it. Audiobooks are not in it. KOReader can also sync how far
you have read.

## Creating an app password

An e-reader signs in with your e-mail address and an app password, never with
your own password:

1. Open **Settings → Devices** in the web app and choose **An e-reader**.
2. Choose **KOReader** or **Another with OPDS**, change the name if you like,
   and choose **Make a password**.
3. Type the password on the e-reader, or copy it. It is shown only once. It is
   shown in groups of four; type it with or without the spaces. The page
   notices when the e-reader uses it for the first time.

**Connected** on the same page lists your app passwords with the day each was
last used. **Revoke**
one when you no longer use the device: it stops working at once, which cannot be
undone. An app password keeps working after you change your password or an admin
resets it, unless **Also revoke app passwords and API keys** is turned on there
(see [Household members](Household-Members.md#changing-your-password)).

Passwords created before Hootshelf could sync still download books, but cannot
sync. Such a password is marked _Downloads only, cannot sync_; create a new one
for KOReader.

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

## Syncing your progress with KOReader

With progress sync you continue where you stopped, in KOReader and Hootshelf.
It works with books downloaded from Hootshelf. When you connect KOReader under
**Settings → Devices**, these steps show there with drawings.

1. Open a book downloaded from Hootshelf, open the top menu, then the tools tab
   (the crossed wrench and screwdriver) and **Progress sync**.
2. **Custom sync server:** enter your server's address followed by `/kosync`,
   such as `https://books.example.net/kosync`. The field already holds
   `https://`: replace it, so that the address is not doubled and a plain
   `http://` address at home stays `http://`.
3. **Register / Login:** enter your e-mail address as the username and the app
   password, then tap **Login**. Do not tap **Register**: accounts are created in
   Hootshelf only.
4. Turn on **Automatically keep documents in sync**, then tap **Push progress
   from this device now**. The book now shows under **Reading** in Hootshelf.

If KOReader asks you to switch the _Action when Wi-Fi is off_ setting before it
turns the sync on, open the top menu, then the gear, **Network** and **Action
when Wi-Fi is off**, and choose **turn on**. It also lets KOReader send when
Wi-Fi is off.

Leave **Document matching method** on **Binary**, KOReader's default. With
**Filename**, a book is found only while it has the name Hootshelf or KOReader
gave it, and not when two books in the library share that name.

### What happens to your reading

- KOReader sends your place when you close a book or the e-reader goes to
  sleep. A book you are not reading starts then; a book you gave up is picked up
  again.
- The last page finishes the book. KOReader's _scroll_ view may never reach the
  very end; finish such a book in Hootshelf.
- A finished book starts a second time only when you are within its first 5%.
- Your progress for the day is the furthest page you reached, counted by the
  book's page count in Hootshelf, so it can differ from KOReader's page number.
  A book without a page count gets no progress.
- The day is the day the server receives your place, in its time zone (see
  `TZ` under [Configuration](Configuration.md)). Reading offline counts for the
  day the e-reader is online again.
- In Hootshelf's readers you continue at about the same place. KOReader asks
  before it jumps to where you got in Hootshelf, and lands on about the same
  paragraph of an EPUB or page of a PDF.

### Books Hootshelf does not know

A book that did not come from your library is not tracked: Hootshelf keeps
neither its title nor its place. The app password that sent it shows _sent an
unknown book_, until it sends one from your library.
