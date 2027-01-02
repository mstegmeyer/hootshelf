# Files and folders

Hootshelf keeps your e-books in `/ebook` and your audiobooks in `/audiobook`.
An admin decides how the files and folders in there are named, under
**Settings → Files**, under "How files are named", in the web app. The setting is for
the whole household. In the [public demo](Public-Demo.md) it cannot be saved.

!["How files are named" in the settings with the layouts to choose from](images/files-and-folders.webp)

## The three layouts

Here is what each makes of "Dune Messiah", book 2 of the series "Dune", and of
"The White Plague", which belongs to no series.

**Author / Title**, the default:

```text
/ebook/Herbert, Frank/Dune Messiah.epub
/ebook/Herbert, Frank/The White Plague.epub
/audiobook/Herbert, Frank/Dune Messiah.m4b
/audiobook/Herbert, Frank/The White Plague/01 - Prologue.mp3
```

**Author / Series / Title**:

```text
/ebook/Herbert, Frank/Dune/02 - Dune Messiah.epub
/ebook/Herbert, Frank/The White Plague.epub
/audiobook/Herbert, Frank/Dune/02 - Dune Messiah.m4b
/audiobook/Herbert, Frank/The White Plague/01 - Prologue.mp3
```

**No author folders**:

```text
/ebook/Herbert, Frank - Dune Messiah.epub
/ebook/Herbert, Frank - The White Plague.epub
/audiobook/Herbert, Frank - Dune Messiah.m4b
/audiobook/Herbert, Frank - The White Plague/01 - Prologue.mp3
```

An audiobook in one file, such as an M4B, lies directly among the others. If a
cover, a PDF or other files came with it, it gets a folder of its own, named as
the file is, and all of them go in:
`Herbert, Frank/Dune Messiah/Dune Messiah.m4b`.
Its [transcript](Transcripts.md#the-files-beside-the-audio) needs no folder and lies beside
it, as `Dune Messiah.vtt`.

An audiobook in several files always has its own folder. The tracks are
numbered through all discs, with three digits from 100 tracks on. Other files
keep their name and their place in that folder, and folders such as "CD 1" that
end up empty are removed.

## Own patterns

"Own patterns" opens three fields: **E-books**, **Audiobooks in one file** and
**Audiobooks in several files**. Each takes a pattern for the whole path below
`/ebook` or `/audiobook`, made of words in braces and any text you like. For
example, `{language}/{author}/{title}{ (year)}` gives:

```text
en/Frank Herbert/Dune Messiah (1969).epub
```

Hootshelf adds the ending, such as `.epub` or `.m4b`, itself.

The fields start with the layout you had chosen. Each shows an example or what
is wrong while you type, and "Preview" shows both folders with a few sample
books. The **{}** button, or typing `{`, lists the words.

### The words

The words are English in every interface language.

| Word            | Becomes                                                          | Example        |
| --------------- | ---------------------------------------------------------------- | -------------- |
| `{author}`      | The first author, or "Unknown author"                            | Frank Herbert  |
| `{author_sort}` | The book's "Sort as", usually surname first, or "Unknown author" | Herbert, Frank |
| `{title}`       | The title                                                        | Dune Messiah   |
| `{series}`      | The series                                                       | Dune           |
| `{number}`      | The number in the series, two digits; 1.5 becomes `01.5`         | 02             |
| `{year}`        | The year of publication                                          | 1969           |
| `{language}`    | The book's language                                              | en             |
| `{track}`       | The track's number. Several files only                           | 01             |
| `{track_title}` | The track's title. Several files only                            | Chapter 1      |

A track without a title in its tags takes the name its file came with. A track
number at the start of a title is not repeated: track 1, titled
`01 - Chapter 1`, is named `01 - Chapter 1`, not `01 - 01 - Chapter 1`.

### The rules

- Text inside the braces belongs to the word. `{number - }{title}` gives
  `02 - Dune Messiah`, and just `The White Plague` for a book without a number:
  the dash goes too.
- A pair of braces holds one word.
- `/` starts a new folder; the last part is the file name. A part that comes out
  empty is left out, so `{series}/{title}` puts a book without a series
  directly in `/ebook` or `/audiobook`. A `/` cannot stand inside braces.
- Every pattern needs `{title}`.
- For several files, `{title}` must be in a folder name, and `{track}` must come
  after that folder, as in `{title}/{track}`. `{track_title}` comes after it
  too.
- A pattern has at most 200 characters.
- Characters that Windows, macOS or Linux do not allow become `_`, so the title
  "Either/Or" is one name, `Either_Or`, not two folders. Each name is cut at
  100 characters, in scripts such as Japanese at about 80, and has no dot at its
  start or end.

## When a name is taken

Nothing is replaced because of its name. The newcomer gets " (2)", then " (3)"
and so on.

- An e-book's EPUB and PDF share a name: `Dune.epub` and `Dune.pdf`.
- Audiobook files have names that differ by more than the ending: next to
  `Dune.m4b`, another book's `Dune.mp3` becomes `Dune (2).mp3`. The same goes
  for the tracks of one audiobook.
- An audiobook's folder belongs to it alone, so that moving or deleting it
  never touches another book. With Author / Series / Title, an audiobook "Dune"
  in several files that belongs to no series would want
  `Herbert, Frank/Dune/`, where the series "Dune" keeps its books. One of the
  two folders gets " (2)".

## When files move

Saving a change asks first, for example "Move 120 e-books and 12 audiobooks?",
and shows one book's old and new path. "Save and move" starts it. If no file
has to move, it saves without asking.

The books are moved one after another while you go on using the library, and
the page shows how far it is. You cannot save again until it is done.

Files also move when you edit a book or rename a series and a name they use
changes.

A book whose e-book file or one of whose tracks is missing stays where it is.
The page says how many files could not be moved, and the
[server's log](Troubleshooting.md) says why. "Save" tries them again, for
example once a NAS folder is back. After a stop in the middle, or when something
could not be moved, the server also goes through all books again at its next
start.

**Synced folders** are synced again where names change, for example to an
e-reader. KOReader keeps your reading progress.

## The update from an earlier version

Earlier versions kept whatever names audiobook files came with, always in a
folder `<author>/<title>/`. After the update, the server renames them to the
default once, on its own and without asking:

```text
before  Herbert, Frank/Dune Messiah/dune-messiah.m4b
after   Herbert, Frank/Dune Messiah.m4b
```

A single file leaves its folder unless other files lie beside it, and tracks
get new names such as `01 - Chapter 1.mp3`. E-books already match the default.
Synced folders are synced again.

[Back up](Backups-and-Updates.md) the database, `/ebook` and `/audiobook`
before the update: an older database does not find renamed files.
