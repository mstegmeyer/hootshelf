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

const read = <T>(
  start: (done: (value: T) => void, failed: (error: unknown) => void) => void,
) => new Promise<T>(start);

async function filesIn(
  entry: FileSystemEntry,
  folder: string,
): Promise<File[]> {
  const path = folder + entry.name;
  if (entry.isFile) {
    const file = await read<File>((done, failed) =>
      (entry as FileSystemFileEntry).file(done, failed),
    );
    // As a chosen folder's files have it; a dropped one comes without.
    if (folder) {
      Object.defineProperty(file, "webkitRelativePath", { value: path });
    }
    return [file];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const found: File[] = [];
  // A folder is read in batches, until one comes back empty.
  for (;;) {
    const batch = await read<FileSystemEntry[]>((done, failed) =>
      reader.readEntries(done, failed),
    );
    if (batch.length === 0) return found;
    for (const child of batch) {
      found.push(...(await filesIn(child, `${path}/`)));
    }
  }
}

/** The files of a drop, those of dropped folders with their paths. */
export function droppedFiles(data: DataTransfer): Promise<File[]> {
  // The entries must be taken before the event is over.
  const entries = [...data.items].map((item) => item.webkitGetAsEntry?.());
  const plain = [...data.files];
  if (!entries.some((entry) => entry?.isDirectory)) {
    return Promise.resolve(plain);
  }
  return Promise.all(
    entries.map((entry) => (entry ? filesIn(entry, "") : [])),
  ).then((files) => files.flat());
}
