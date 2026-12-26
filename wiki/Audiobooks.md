# Audiobooks

M4B files with chapters and audiobooks of several MP3 or M4A files, uploaded in
the browser ("Choose files" or "Choose a folder") or copied to the server's
import folder: copy an audiobook, a folder or a single file, into
`/audiobook/_import` and pick it under "From the import folder". Many at once go in
[as described below](#importing-many-audiobooks-at-once).

An audiobook in one file is stored as `<author>/<title>.m4b`, one in several
files as a folder `<author>/<title>/` with tracks such as `01 - Chapter 1.mp3`.
An admin can choose other names; see [Files and folders](Files-and-Folders.md).

![A book's page with its audiobook playing in the player bar](images/player.webp)

The player in the browser and in the phone apps keeps your place across
devices and logs your progress as you listen. It skips back and forward,
changes the speed, jumps between chapters and has a sleep timer. How far it
skips and more can be [set under Listening](Listening.md#settings). In the
browser, Space or K plays and pauses, and the arrow keys or J and L skip.

## Importing many audiobooks at once

Coming from Audible or Audiobookshelf? See
[Moving from Audible](Moving-from-Audible.md) first.

Copy the audiobooks into the server's import folder, `/audiobook/_import`, wait
until everything is copied, and open **Settings → Import & export → Import
audiobooks** in the web app (admins only). The page lists one row per
audiobook:

- A folder that holds audio files is one audiobook, however deep it lies. So
  `Author/Title` and `Author/Series/Title` folders work.
- Folders named like "CD 1" or "Disc 2" belong together, to the folder above
  them.
- A single audio file directly in `_import` is one audiobook.
- When the files in one folder name different albums in their tags, each M4B
  file is an audiobook of its own. Other files have to be sorted into a folder
  per book first. Audible's ID in Libation's files tells books apart as well.
- When other books lie beside an audiobook, such as EPUB files, only a single
  audio file is taken out of the folder. An audiobook of several files has to be
  moved into a folder of its own first.

Title, authors, year, cover and chapters come from the files' tags; from files
that Libation wrote also subtitle, series, number and language. Narrators come
from the narrator or composer tag, and only when the book has none yet.
Audiobooks that were added before are not read again. Without tags, the book is
named after its folder or file.

Each row proposes what to do: add the audiobook to a book of the library with
the same title and first author, otherwise add a new book. A book that has an
audiobook already is skipped. Change any row before starting the import.

The audiobooks are then added one after another. Each leaves the import folder
once it is stored, with pictures, PDFs, notes and VTT files from its folder;
anything that fails stays there, and the page says why. A file the library has
already is noticed only at this point, because the list reads just the tags. An
audiobook whose files have changed since, as while they are still being copied,
is not added. "Check again" lists what is left.

## Finding a line

With a transcript of an audiobook you can search for a line you remember, play
from there, and [read along](Listening.md#read-along) while you listen. On the
book's page, open the audiobook's "…" menu and choose
**Transcript…**. There you can have your browser
[write one](#transcribing-in-the-browser) or upload a WebVTT file (.vtt).
Everyone in the household can add, search and remove it. Lines are then found in the
[Library](Library-and-Places.md) and [in the player](Listening.md#search-in-audiobook),
in the browser and in the phone apps. Transcripts are added and removed only in
the browser.

Upload one file for the whole audiobook, or one for each of its audio files.
Name each like its audio file, such as `01 - Chapter 1.vtt`; if the names do not
fit, the files are taken in the order of their names. A file of a part without
speech, such as a music intro, may be empty. Replacing the audiobook removes its
transcript, unless the new files bring one.

An audiobook that is added with a VTT file for every audio file has its
transcript at once, whether you upload it in the browser (choose the VTT files
together with the audio), from the import folder or many at once. Name each like
its audio file, `01.vtt` or `01.mp3.vtt` for `01.mp3`. If one is missing, cannot
be read or is not UTF-8 text, the audiobook is added without a transcript, and
the VTT files stay as they are.

A transcript also lies beside the audio, as one VTT file for each audio file with
the same name. These are copies: changing one changes nothing in Hootshelf until
you upload it. They also take the place of the VTT files that an audiobook
brought from the import folder. Formatting, notes and speaker marks are not
kept, so save such files elsewhere first if you need those. Uploading or removing
a transcript leaves alone any VTT file that Hootshelf did not write or that was
changed since.

Names and invented words are often misheard, so search for the ordinary words
around them. Some limits:

- In Chinese and Japanese, only the beginning of a sentence is found.
- A transcript with one word per line finds two words at most.
- If someone else replaces the audiobook while you have a list of lines open,
  the old lines stay until the list reloads.

### Transcribing in the browser

**Transcribe in this browser** listens to the audiobook on your computer and
writes the transcript. The audio goes to no other service. It needs:

- A current version of Chrome, Safari (26 or later) or Firefox on a computer.
  Phones and tablets cannot do it.
- A graphics chip that the speech model runs on; the dialog says so if yours
  cannot. Have about 4 GB of memory free.
- Hootshelf at an HTTPS address, see [Reverse proxy](Reverse-Proxy.md).
- A book in Arabic, Chinese, Dutch, English, French, German, Greek, Italian,
  Japanese, Korean, Polish, Portuguese, Spanish or Vietnamese.

The first time, the browser downloads a speech model of 1.3 GB from Hugging Face
and keeps it for the next audiobook.

In Chrome, a Mac with an M4 Pro needs about half an hour for a book of ten hours.
Safari and Firefox take two to three times as long, other computers can take much
longer. You can use Hootshelf meanwhile, or another tab, as long as this one stays
open and the computer awake. Safari also pauses soon after the tab is hidden or
covered by other windows, and goes on when you return to it.

What is done is saved every few minutes and can be searched at once. After
**Stop**, a closed tab or a restart, open the dialog again and choose
**Continue**; any computer in the household can go on. More audiobooks wait in
line in the same tab.

An unfinished transcript has no VTT files beside the audio yet.

### Making a transcript yourself

Without such a browser, or for another language, a program can write the file.
[whisper.cpp](https://github.com/ggml-org/whisper.cpp) writes one from the audio
on your own computer. Download and build it as its page describes under "Quick
start", then copy the audiobook into its folder and run these there: the first
downloads a speech model (about 1.6 GB), the others turn `Dune.m4b` into
`Dune.vtt`. `-l` is the book's language (`de` is German); without it,
whisper.cpp expects English. M4B and M4A files have to be converted first, here
with [ffmpeg](https://ffmpeg.org).

```sh
sh ./models/download-ggml-model.sh large-v3-turbo
ffmpeg -i Dune.m4b -ar 16000 -ac 1 -c:a pcm_s16le Dune.wav
./build/bin/whisper-cli -m models/ggml-large-v3-turbo.bin -l de -f Dune.wav -ovtt -of Dune
```

MP3 files need no conversion (whisper.cpp reads flac, mp3, ogg and wav). For a
folder of them, run this in that folder, with the path to whisper.cpp in the
first line:

```sh
whisper=/path/to/whisper.cpp
for f in *.mp3; do "$whisper/build/bin/whisper-cli" -m "$whisper/models/ggml-large-v3-turbo.bin" -l de -f "$f" -ovtt -of "${f%.mp3}"; done
```

## Listening on the phone

The phone apps play an audiobook in the background, from your server or from
the phone once it is downloaded; see [Listening](Listening.md).
