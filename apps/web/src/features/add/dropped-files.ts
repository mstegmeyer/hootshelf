import { audioTypes } from "../uploads/upload";

const audio = audioTypes.split(",").filter((extension) => extension !== ".vtt");
const endsIn = (file: File, extensions: string[]) =>
  extensions.some((extension) => file.name.toLowerCase().endsWith(extension));

/** "Dune/CD 2/01.mp3" lies in "Dune": the discs of a set are one audiobook. */
const folderOf = (file: File) =>
  (file.webkitRelativePath || file.name)
    .split("/")
    .slice(0, -1)
    .filter((part) => !/^(cd|dis[ck]|dvd)[ _-]*\d+$/i.test(part))
    .join("/");

/**
 * Each e-book for itself, the audio files of one folder as one audiobook with
 * their transcripts, and what cannot be added.
 */
export function sortDropped(files: File[]) {
  const ebooks: File[] = [];
  const folders = new Map<string, File[]>();
  const transcripts: File[] = [];
  const refused: File[] = [];
  for (const file of files) {
    if (file.name.startsWith(".")) continue;
    if (endsIn(file, [".epub", ".pdf"])) ebooks.push(file);
    else if (endsIn(file, audio)) {
      const folder = folderOf(file);
      folders.set(folder, [...(folders.get(folder) ?? []), file]);
    } else if (endsIn(file, [".vtt"])) transcripts.push(file);
    else refused.push(file);
  }
  for (const file of transcripts) {
    const beside = folders.get(folderOf(file));
    (beside ?? refused).push(file);
  }
  return { ebooks, audiobooks: [...folders.values()], refused };
}
