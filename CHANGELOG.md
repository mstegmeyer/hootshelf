# Changelog

What changed for the people who use Hootshelf, in one short line each. The
parts under "App stores" go to Google Play and the App Store, the others start
the release notes on GitHub. See "Releases" in [CONTRIBUTING.md](CONTRIBUTING.md).
Older versions are described on the
[releases page](https://github.com/mstegmeyer/hootshelf/releases).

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
- Web app: a click in the header of the Library and Loans pages is no longer lost while the page loads.
- Web app: a tap on the Reading page's tabs is no longer lost while the page loads.
- Web app: a tap on the Statistics page's member switch is no longer lost while the page loads.
- Android app: icons are no longer cut off when the system's text is set large.
- Android app: the player's two skip buttons now match, with the number centred.
- **iPhone Duo:** pages no longer run under the tab bar and the clock.
- Android app: the chapter lists of audiobooks and e-books show every chapter and can be scrolled back up.

### Good to know

- E-books to import now go into `/ebook/_import`. The old folder works until 2.0 ([details](https://github.com/mstegmeyer/hootshelf/blob/main/UPGRADE-2.0.md)).

### App stores: English

Icons stay whole when your phone's text is set large.
On iPhone Duo, pages no longer run under the tab bar and the clock.
On Android, the player's skip buttons now match.
Audiobooks and e-books always list all their chapters.

With your server updated to 1.1:

- Faster and more reliable book lookup
- More covers to choose from
- Fewer duplicates when you add books
- See whether you read in print, as an e-book or as an audiobook

### App stores: Deutsch

Symbole bleiben vollständig, wenn die Schrift deines Handys groß eingestellt ist.
Auf dem iPhone Duo liegen Seiten nicht mehr unter Tableiste und Uhr.
Auf Android sehen die Tasten zum Springen im Player jetzt gleich aus.
Hörbücher und E-Books listen immer alle Kapitel auf.

Wenn dein Server auf 1.1 aktualisiert ist:

- Schnellere und zuverlässigere Büchersuche
- Mehr Cover zur Auswahl
- Weniger Duplikate beim Hinzufügen
- Sieh, ob du gedruckt, als E-Book oder als Hörbuch gelesen hast
