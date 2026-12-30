# Changelog

What changed for the people who use Hootshelf, in one short line each. The
parts under "App stores" go to Google Play and the App Store, the others start
the release notes on GitHub. See "Releases" in [CONTRIBUTING.md](CONTRIBUTING.md).
Older versions are described on the
[releases page](https://github.com/mstegmeyer/hootshelf/releases).

## 1.2.0

### Highlights

- **iPad, iPhone Duo and Android tablets:** the library and the chosen book now share the screen half and half.
- **iPhone and iPad:** you can now support Hootshelf with a tip, under More.
- **A new password** can also revoke app passwords and API keys.
- **Choose cover** now also finds covers for books without an ISBN, by title.
- **New audiobooks** get their description and genre from their files, and the import folder's get what is missing from the catalogues.
- **E-books from the import folder** get a genre, from their files or the catalogues.

### Fixed

- Phone apps: a link in a PDF only opens web pages, mail and other pages of the book.
- Phone apps: the Server page shows the app's version again instead of 0.0.0.
- Phone apps: signing out leaves less behind on the phone, and a reinstalled iPhone app asks you to sign in again.
- Other services on your server's address can no longer change your wishlist link.
- A book's details name each catalogue only once.
- KOReader: a damaged PDF no longer holds up syncing and e-book uploads.
- The transcript dialog has tidier buttons, and a Done button once the transcript is there.

### App stores: English

On large screens, your library and the chosen book now share the space half and half. The Server page shows the app's version again. When you set a new password, you can also revoke app passwords and API keys. Choose cover now also finds covers for books without an ISBN. Signing out leaves less behind on your phone. Under More, you can support Hootshelf with a tip.

### App stores: Deutsch

Auf großen Bildschirmen teilen sich deine Bibliothek und das gewählte Buch den Platz jetzt je zur Hälfte. Die Seite „Server“ zeigt wieder die Version der App. Mit einem neuen Passwort kannst du auch App-Passwörter und API-Schlüssel widerrufen. „Cover auswählen“ findet jetzt auch Cover für Bücher ohne ISBN. Beim Abmelden bleibt weniger auf deinem Handy zurück. Unter „Mehr“ kannst du Hootshelf mit einem Trinkgeld unterstützen.

## 1.1.0

### Highlights

- **AI assistants over MCP:** Claude and others can search your library, log reading and loans, and add or correct books ([how to connect one](https://github.com/mstegmeyer/hootshelf/wiki/Assistants-and-Scripts)).
- **API keys** for your own scripts.
- **E-book import:** details are now found without an ISBN, too.
- **Uploaded audiobooks** get better details from their files.
- **More covers** to choose from, now also searched by title.
- **Fewer duplicates** when you add or import books.
- **Print, e-book or audiobook:** Hootshelf keeps how you read each book, and the statistics show it.

### Fixed

- Open Library lookups are faster, fail less often and show ISBNs again.
- Web app: clicks are no longer lost while the Library, Loans, Reading and Statistics pages load.
- iPhone Duo: pages no longer run under the tab bar and the clock.
- Android app: chapter lists show every chapter, icons stay whole with large text, and the player's skip buttons match.

### Good to know

- E-books to import now go into `/ebook/_import`. The old folder works until 2.0 ([details](https://github.com/mstegmeyer/hootshelf/blob/main/UPGRADE-2.0.md)).

### App stores: English

Fixes for the layout, icons and chapter lists.

With your server updated to 1.1:

- Keep how you read each book: in print, as an e-book or as an audiobook
- Faster and more reliable book lookup
- More covers to choose from
- Fewer duplicates when you add books

### App stores: Deutsch

Korrekturen an Layout, Symbolen und Kapitellisten.

Wenn dein Server auf 1.1 aktualisiert ist:

- Halte fest, wie du ein Buch gelesen hast: gedruckt, als E-Book oder als Hörbuch
- Schnellere und zuverlässigere Büchersuche
- Mehr Cover zur Auswahl
- Weniger Duplikate beim Hinzufügen
