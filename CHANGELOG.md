# Changelog

What changed for the people who use Hootshelf, written once per release. The
parts under "App stores" go to Google Play and the App Store, the others start
the release notes on GitHub. See "Releases" in [CONTRIBUTING.md](CONTRIBUTING.md).
Older versions are described on the
[releases page](https://github.com/mstegmeyer/hootshelf/releases).

## 1.1.0

### Highlights

- **Connect an AI assistant.** Claude and other assistants can find books, log your reading, lend and take back, add books and their files, and correct a book's details over MCP. They also find books without a cover or an ISBN, and can look at the catalogues' covers and choose one. They cannot delete books or files. The wiki shows [how to connect one](https://github.com/mstegmeyer/hootshelf/wiki/Assistants-and-Scripts).
- **API keys for your own scripts.** Each member can create keys in the web app under Settings → Apps & e-readers, read only or read and write, and revoke them at any time.
- **Details for e-books without an ISBN.** The import now also looks for an ISBN printed in the book, then searches by title and author. When nothing is certain, you choose. It also notices when a file carries the ISBN of another book.
- **Fewer duplicates.** "The Mistake (Off-Campus Book 2)" by "Kennedy, Elle" is recognised as "The Mistake" by Elle Kennedy. Volumes such as "One Piece (Band 2)" stay books of their own. A title that includes the subtitle, such as "Emma - A Novel", is offered as a possible match.
- **More covers to choose from.** When the catalogues have no cover for a book's ISBN, "Choose cover" now searches by title and author, in the web app and on the phone.
- **Better details for uploaded audiobooks.** They are now read like those from the import folder: no "(Unabridged)" in the title, several authors kept apart, and subtitle, series and language from Libation's files. People who only wrote a foreword or an introduction are no longer listed as authors or narrators, wherever the audiobook comes from.

### Fixed

- Looking up an ISBN at Open Library is faster and fails less often.
- Open Library's results in the title search show ISBN, language and publisher again.
- A file with extremely long texts in its tags no longer slows the server down. Such texts are now cut.

### Good to know

- E-books to import now belong in `/ebook/_import`. The old place, `/audiobook/_import`, works until version 2.0; [what to do before that](https://github.com/mstegmeyer/hootshelf/blob/main/UPGRADE-2.0.md).

### App stores: English

With your server updated to 1.1:

- Looking up an ISBN is faster and works more often.
- Books found by title show their ISBN and language again.
- When an ISBN has no cover, "Choose cover" now also searches by title.
- Adding a book notices more often that you already have it.

### App stores: Deutsch

Wenn dein Server auf 1.1 aktualisiert ist:

- Die Suche nach einer ISBN ist schneller und klappt öfter.
- Über den Titel gefundene Bücher zeigen wieder ISBN und Sprache.
- Gibt es zu einer ISBN kein Cover, sucht „Cover auswählen“ jetzt auch über den Titel.
- Beim Hinzufügen fällt öfter auf, dass du ein Buch schon hast.
