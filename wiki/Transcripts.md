# Transcripts

A transcript is the text of an audiobook with the time of every line. With one
you can [search for a line you remember](#searching-for-a-line) and play from
there, and [read along](#reading-along) while you listen, in the browser and in the
phone apps. In the [public demo](https://demo.hootshelf.com), _Aesop's Fables_ has
one to try.

![A book's page with its audiobook playing and the text above the player, the line being spoken marked](images/read-along.webp)

## Searching for a line

- **In all audiobooks:** search in **Find or add** (phone apps: **Find**), see
  [Library and places](Library-and-Places.md). From three letters on, lines are
  listed under **In audiobooks**, below the books.
- **In one audiobook, in the browser:** open the large
  [player](Listening.md) and type into **Search for a line** above the
  transcript, or choose
  that in the audiobook's "…" menu on the book's page. Enter plays the first line
  found, and Escape brings the text back.
- **In one audiobook, in the phone apps:** open the **Transcript** in the player
  and type into **Search for a line** above it, or choose that in the audiobook's
  "…" menu on the book's page.

Choose a line, and the audiobook plays from just before it. "Back to where you
were" takes you back. Searching all audiobooks needs a connection. In one
audiobook, the phone apps look in the lines they already have, so a downloaded
audiobook can be searched without one.

![A search with lines found in an audiobook](images/library-lines.webp)

Names and invented words are often misheard, so search for the ordinary words
around them. Some limits:

- In Chinese and Japanese, only the beginning of a sentence is found.
- A transcript with one word per line finds two words at most.
- If someone else replaces the audiobook while you have a list of lines open,
  the old lines stay until the list reloads.
- If your phone still has the old version of a replaced audiobook, you can play
  a found line once the new version has downloaded.

## Reading along

The player shows the audiobook's text: in the browser beside the cover in the
large player, and under **Transcript** where the window is narrow; in the phone
apps **Transcript** puts it in place of the cover. The line being spoken is marked and
the text scrolls with it, at any speed.

<img src="images/app-ios-read-along.webp" width="32%" alt="The iPhone app's full player with the text in place of the cover, the line being spoken marked">

Choose a line to play from there. When you scroll by hand, the text stays where
you put it until you choose **Back to the current line** or move the audiobook to
another place, such as to a line, a chapter or a search result. With the
keyboard, the arrow keys go from line to line and Enter plays one.

The text can contain mistakes, above all when a computer wrote it. If the
transcript is not finished, it ends with "Transcribed up to here".

In the phone apps, the screen stays on while you read along, and a downloaded
audiobook has its text without a connection too. With VoiceOver or TalkBack on,
the text does not scroll by itself; **Back to the current line** takes you to
the line being spoken.

## Adding a transcript

On the book's page in the web app, open the audiobook's "…" menu and choose
**Add a transcript**. There you can

- have your browser [write one](#transcribing-in-the-browser), or
- [upload one](#uploading-a-transcript) that you have or
  [made yourself](#making-a-transcript-yourself).

Once there is one, the menu has **Manage transcript** instead, where you can
find under **More** how to make it again, upload another, download or remove
it. "Undo" brings a removed one back for ten seconds.

Everyone in the household can add and remove transcripts, and one is there for
all. The phone apps use them, but cannot add or remove any.

![The transcript dialog, with the one button that makes a transcript](images/transcript.webp)

### Transcribing in the browser

**Make a transcript** listens to the audiobook on your own device and writes the
transcript. It takes the best speech model that runs there and the book's
language; **Options** has the language, the model and the upload. The audio goes
to no other service. It needs:

- A current version of Chrome, Safari (26 or later) or Firefox.
- A graphics chip that the speech model runs on; the dialog says so if yours
  cannot.
- Hootshelf at an HTTPS address, see [Reverse proxy](Reverse-Proxy.md).
- A book in Arabic, Chinese, Dutch, English, French, German, Greek, Italian,
  Japanese, Korean, Polish, Portuguese, Spanish or Vietnamese.

There are two speech models to choose from:

|                                             | Best quality          | Small                         |
| ------------------------------------------- | --------------------- | ----------------------------- |
| Model                                       | Cohere Transcribe 2.0 | Cohere Transcribe 2.0 Nano    |
| Download                                    | 1.3 GB                | 286 MB                        |
| Runs on                                     | computers             | computers, phones and tablets |
| Wrong words in our test, German             | 2 of 100              | 3 of 100                      |
| Ten hours in Chrome on a Mac with an M4 Pro | about 30 minutes      | less than half of that        |

Take **Best quality** if you can. **Small** is for phones, for computers with
little memory (Best quality needs about 4 GB free), and for a transcript in a
hurry. The first time, the browser downloads the model from Hugging Face and keeps
it for the next audiobook.

Transcribing uses a lot of energy, and the device may get hot, a phone very hot.
Keep it plugged in.

Safari and Firefox take two to three times as long as Chrome, and other computers
can take much longer. You can use Hootshelf meanwhile, or another tab, as long as
this one stays open and the computer awake. Safari also pauses soon after the tab
is hidden or covered by other windows, and goes on when you return to it. On a
phone, keep the page in front and the screen on.

What is done is saved every few minutes and can be searched at once. When the
page is reloaded, it goes on by itself. After **Stop**, a closed tab or a restart,
open the dialog again and choose **Continue**; any device in the household that
the same model runs on can go on. More audiobooks wait in line in the same tab.

To make a finished transcript anew, such as with the other model, choose
**Make it again** under **More**. The old transcript stays until the first lines of the new
one are saved, and is replaced then.

If it does not start or stops early, see
[Troubleshooting](Troubleshooting.md#an-audiobook-cannot-be-transcribed).

#### Who made it

Hootshelf did not make the speech models, and Cohere has no part in Hootshelf:

- [Cohere](https://cohere.com) made
  [Cohere Transcribe 2.0](https://huggingface.co/CohereLabs/cohere-transcribe-2.0)
  and [Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano)
  (Apache License 2.0).
- Robert Wittams converted
  [both](https://huggingface.co/rjwittams/cohere-transcribe-2-onnx-q4)
  [models](https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4) for
  browsers and wrote [Earshot](https://github.com/rjwittams/earshot), from which
  Hootshelf has the code around them (Apache License 2.0).
- [ONNX Runtime](https://onnxruntime.ai) by Microsoft runs them (MIT License).

### Uploading a transcript

Hootshelf takes WebVTT files (.vtt). Upload one for the whole audiobook, or one
for each of its audio files. Name each like its audio file, such as
`01 - Chapter 1.vtt`; if the names do not fit, the files are taken in the order
of their names. A file of a part without speech, such as a music intro, may be
empty.

An audiobook that is added with a VTT file for every audio file has its
transcript at once, whether you upload it in the browser (choose the VTT files
together with the audio), from the import folder or many at once. Name each like
its audio file, `01.vtt` or `01.mp3.vtt` for `01.mp3`. If one is missing, cannot
be read or is not UTF-8 text, the audiobook is added without a transcript, and
the VTT files stay as they are.

Replacing the audiobook removes its transcript, unless the new files bring one.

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

## The files beside the audio

A finished transcript also lies beside the audio, as one VTT file for each audio
file with the same name. These are copies: changing one changes nothing in
Hootshelf until you upload it. They also take the place of the VTT files that an
audiobook brought from the import folder. Formatting, notes and speaker marks are
not kept, so save such files elsewhere first if you need those. Uploading or
removing a transcript leaves alone any VTT file that Hootshelf did not write or
that was changed since.

The transcripts are in the [backups](Backups-and-Updates.md#backups) too.
