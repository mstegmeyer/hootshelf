# Demo e-books, audiobooks and covers

## E-books

The nine EPUB files of the demo instance, all from Project Gutenberg
(https://www.gutenberg.org) and kept unmodified, under the Project Gutenberg
License. The texts are in the public domain in Germany: every author died
before 1956.

| File                                                         | Source                                               | Author died |
| ------------------------------------------------------------ | ---------------------------------------------------- | ----------- |
| `jane-austen_pride-and-prejudice.epub`                       | https://www.gutenberg.org/ebooks/42671.epub3.images  | 1817        |
| `arthur-conan-doyle_the-adventures-of-sherlock-holmes.epub`  | https://www.gutenberg.org/ebooks/1661.epub3.images   | 1930        |
| `charles-dickens_a-christmas-carol.epub`                     | https://www.gutenberg.org/ebooks/46.epub3.images     | 1870        |
| `franz-kafka_die-verwandlung.epub`                           | https://www.gutenberg.org/ebooks/22367.epub3.images  | 1924        |
| `theodor-fontane_effi-briest.epub`                           | https://www.gutenberg.org/ebooks/5323.epub3.images   | 1898        |
| `jules-verne_le-tour-du-monde-en-quatre-vingts-jours.epub`   | https://www.gutenberg.org/ebooks/46541.epub.noimages | 1905        |
| `horacio-quiroga_cuentos-de-amor-de-locura-y-de-muerte.epub` | https://www.gutenberg.org/ebooks/13507.epub.noimages | 1937        |
| `carlo-collodi_le-avventure-di-pinocchio.epub`               | https://www.gutenberg.org/ebooks/52484.epub.noimages | 1890        |
| `louis-couperus_de-stille-kracht.epub`                       | https://www.gutenberg.org/ebooks/67219.epub.noimages | 1923        |

## Audiobooks

The seven audiobooks of the demo instance, from LibriVox
(https://librivox.org), whose recordings are released into the public domain
(CC0 1.0). The works are in the public domain in Germany (every author died
before 1956). The recordings were re-encoded to mono 24 kbps (AAC `.m4b` with
chapter markers and MP3 files) to keep the repository and image small.

`aesop_aesops-fables.vtt` is the transcript of `aesop_aesops-fables.m4b`. A
speech model wrote it, and its mistakes are left in, as in any transcript.

The transcripts of the other recordings have their times from a speech model
and their words from the printed text, because the model left out most of the
punctuation. Where the reader's edition differs, the reader's words are kept in
French and Italian. The texts are Gutenberg's 52484 (Collodi) and 17161 (Busch)
and Wikisource's _Le Petit Chaperon Rouge_ (Perrault, edition of 1826), _La
tortuga gigante_ (Quiroga) and _Het kasteel dat er niet was_ (Couperus).
"Fairy Tales and Stories" has none, so that visitors can try transcribing.

| File / folder                                      | Source                                                                                      | Author died |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------- |
| `aesop_aesops-fables.m4b`                          | https://librivox.org/aesops-fables-volume-12-fables-276-284/                                | c. 564 BCE  |
| `hans-christian-andersen_fairy-tales-and-stories/` | https://librivox.org/fairy-tales-and-stories-by-hans-christian-andersen/                    | 1875        |
| `wilhelm-busch_max-und-moritz.m4b`                 | https://librivox.org/max-und-moritz-by-wilhelm-busch/                                       | 1908        |
| `charles-perrault_le-petit-chaperon-rouge.m4b`     | no. 2 of https://librivox.org/contes-du-temps-passe-avec-des-moralites-by-charles-perrault/ | 1703        |
| `horacio-quiroga_la-tortuga-gigante.m4b`           | no. 4 of https://librivox.org/cuentos-de-la-selva-para-los-ninos-by-horacio-quiroga/        | 1937        |
| `carlo-collodi_pinocchio.m4b`                      | chapters 1 and 2 of https://librivox.org/le-avventure-di-pinocchio-by-c-collodi/            | 1890        |
| `louis-couperus_het-kasteel-dat-er-niet-was.m4b`   | no. 4 of https://librivox.org/korte-verhalen-van-louis-couperus-by-louis-couperus/          | 1923        |

## Covers

`covers/` holds the covers that replace a file's own. The printed books' covers
are not here: the demo asks the catalogues for them.

| File                                          | Source                                                                                                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pride-and-prejudice.jpg`                     | The binding of the 1894 edition by Hugh Thomson (died 1920), in the public domain, from https://www.gutenberg.org/ebooks/1342, made smaller                                  |
| `le-tour-du-monde-en-quatre-vingts-jours.jpg` | The title page of Hetzel's edition, drawn by Léon Benett (died 1916) and Alphonse de Neuville (died 1885), in the public domain, from https://www.gutenberg.org/ebooks/46541 |
| `le-avventure-di-pinocchio.jpg`               | The cover by Carlo Chiostri (died 1939), in the public domain, from https://www.gutenberg.org/ebooks/52484                                                                   |
| the others                                    | Drawn for this demo. The `.svg` beside each is what it was rendered from, 800 × 1200 pixels, with the fonts Literata and Inter                                               |
