# Book catalogues and covers

Book metadata is looked up in Open Library and the catalogue of the Deutsche
Nationalbibliothek (DNB). Google Books needs an API key and is only asked when
one is set. Without one, an English book that Open Library does not know, or
does not answer for, stays without details, so a key makes lookups more
reliable. The base URLs exist so tests can point the server at a local stub.

The catalogues, Open Library above all, now and then stall or refuse for a
moment. The server waits up to five seconds for an answer and asks once more
after a short pause. "The catalogues cannot be reached" means that a catalogue
failed twice and no other one knew the book.

Two more national catalogues answer for the ISBNs of their own country. They are
not asked for other ISBNs, nor when you search by title:

- the Bibliothèque nationale de France (BnF) for 978-2 and 979-10,
- the Biblioteca Nacional de España (BNE) for 978-84 and 979-13.

Admins can view and change catalogue settings in the web app under
**Settings → Catalogues**:

- **Status and testing**: see whether each catalogue is on, off, or waiting for
  a Google Books API key. "Test them all", or a press on one catalogue's answer,
  runs a lookup against a known ISBN and shows how long it took or why it failed.
  Nothing is asked before.
- **Order and switches**: drag the catalogues by their grip or use the arrows, turn individual
  catalogues on or off, and choose whether the national catalogue of an ISBN is
  asked first (on by default): the DNB for `978-3`, the BnF and the BNE for
  their own ISBNs.
- **Google Books API key**: save, replace or remove a key directly in the
  browser without restarting the server. The key is stored in `library.db` (and
  included in database backups) and never sent back to clients. When
  `GOOGLE_BOOKS_API_KEY` is set in the environment, it takes precedence and
  shows as read-only.
- **DNB covers**: enable or disable DNB covers in the browser (using
  `https://portal.dnb.de/opac/mvb/cover`), unless `DNB_COVERS_URL` is set in
  the environment, which takes precedence.

The cover comes from the first source that has one, in the order the sources are
asked: by default, the DNB first for ISBNs starting with 978-3 and Open Library
first for all others. The BnF and the BNE give no covers. When no source has a
cover for the edition, and Open Library is enabled, the cover of another edition
of the same work on Open Library is taken. The pencil on a cover opens "Choose
cover", which lists the covers of all sources for the book's ISBNs, and up to 30
of other editions from Open Library.
On a book's page a cover you press is the book's at once; the first one in the
list puts the old one back as long as "Choose cover" is open. In the web app you
can also paste or drop a picture of your own there.

When the book has no ISBN, or the catalogues have answered and that list would be
empty, "Choose cover" searches Open Library by the book's title and first author
instead and lists what it finds under "Possibly another edition". Check the
picture before you take it: a title search also finds other books. For that reason such a cover is never taken by itself, neither
when a book is added nor when an assistant or a script asks for the catalogues'
cover.

When an assistant or a script asks for that cover and no catalogue has one, the
answer names the catalogues that the settings kept from being asked: a catalogue
that is turned off, the DNB covers, or Google Books without a key. While Open
Library is on, it also points to "Choose cover" for a search by title.

The DNB has covers for most German books, but the server does not ask for them
unless you turn on DNB covers on the **Catalogues** tab or set
`DNB_COVERS_URL` to `https://portal.dnb.de/opac/mvb/cover`.
The DNB [shows these covers](https://www.dnb.de/EN/catalogueimage) in its own
catalogue through the cover service of the VLB, under an agreement for
libraries, and refers anyone who wants to re-use them to the VLB. Whether your
use is covered is for you to decide. The service does not answer browsers, so
your server fetches these covers for the web and phone apps.

| Variable                  | Default                                       | Purpose                                                  |
| ------------------------- | --------------------------------------------- | -------------------------------------------------------- |
| `GOOGLE_BOOKS_API_KEY`    | unset                                         | Enables Google Books lookups (overrides the web setting) |
| `OPEN_LIBRARY_URL`        | `https://openlibrary.org`                     | Open Library base URL                                    |
| `OPEN_LIBRARY_COVERS_URL` | `https://covers.openlibrary.org`              | Open Library cover images                                |
| `GOOGLE_BOOKS_URL`        | `https://www.googleapis.com`                  | Google Books base URL                                    |
| `DNB_SRU_URL`             | `https://services.dnb.de/sru/dnb`             | DNB SRU catalogue endpoint                               |
| `DNB_COVERS_URL`          | unset                                         | Enables DNB cover images (overrides the web setting)     |
| `BNF_SRU_URL`             | `https://catalogue.bnf.fr/api/SRU`            | BnF SRU catalogue endpoint                               |
| `BNE_SRU_URL`             | `https://catalogo.bne.es/view/sru/34BNE_INST` | BNE SRU catalogue endpoint                               |
