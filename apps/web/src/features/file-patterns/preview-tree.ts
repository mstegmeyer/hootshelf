import {
  type BookNames,
  checkPattern,
  type FilePatterns,
  fileParts,
  type PatternKind,
  patternKinds,
  trackParts,
  usesSeries,
} from "@hootshelf/core";
import {
  dune,
  duneMessiah,
  ebooks,
  singleFileAudiobooks,
  trackedAudiobooks,
} from "./samples";

export type TreeRow = {
  name: string;
  depth: number;
  folder: boolean;
  noSeries: boolean;
  more: number;
};

type SampleFile = {
  book: BookNames;
  /** The names from the root down, the last one with its ending. */
  parts: string[];
  /** Which of the parts is the book's own: its file or its folder. */
  own: number;
  /** The tracks that follow this one. */
  more: number;
};

const withEnding = (parts: string[], ending: string) => [
  ...parts.slice(0, -1),
  `${parts.at(-1)}${ending}`,
];

function sampleFiles(kind: PatternKind, pattern: string): SampleFile[] {
  if (kind === "tracks") {
    return trackedAudiobooks.map(({ book, firstTrack, more, ending }) => {
      const tracks = Array.from({ length: more + 1 }, () => ({
        title: firstTrack,
      }));
      const { folder, files } = trackParts(pattern, book, tracks);
      const parts = withEnding([...folder, ...(files[0] ?? [])], ending);
      return { book, parts, own: folder.length - 1, more };
    });
  }
  const samples = kind === "ebook" ? ebooks : singleFileAudiobooks;
  return samples.map(({ book, ending }) => {
    const parts = withEnding(fileParts(pattern, book), ending);
    return { book, parts, own: parts.length - 1, more: 0 };
  });
}

const exampleBooks = {
  ebook: duneMessiah,
  audiobook: dune,
  tracks: duneMessiah,
};

/** Where a sample book's file would be, for a checked pattern. */
export function examplePath(
  kind: PatternKind,
  pattern: string,
  book: BookNames = exampleBooks[kind],
) {
  const file = sampleFiles(kind, pattern).find((f) => f.book === book);
  return file?.parts.join("/") ?? "";
}

type Node = Omit<TreeRow, "depth"> & { children: Map<string, Node> };

function rowsOf(level: Map<string, Node>, depth: number): TreeRow[] {
  return [...level.values()]
    .sort((a, b) => a.name.localeCompare(b.name, "en"))
    .flatMap(({ children, ...row }) => [
      { ...row, depth },
      ...rowsOf(children, depth + 1),
    ]);
}

/** The sample books below `/ebook` or `/audiobook`, for checked patterns. */
export function previewTree(
  patterns: FilePatterns,
  root: "ebook" | "audiobook",
): TreeRow[] {
  const kinds: PatternKind[] =
    root === "ebook" ? ["ebook"] : ["audiobook", "tracks"];
  const tree = new Map<string, Node>();
  for (const kind of kinds) {
    const marksNoSeries = usesSeries(patterns[kind]);
    for (const file of sampleFiles(kind, patterns[kind])) {
      let level = tree;
      file.parts.forEach((name, index) => {
        const folder = index < file.parts.length - 1;
        const key = folder ? `${name}/` : name;
        const node = level.get(key) ?? {
          name,
          folder,
          noSeries: false,
          more: folder ? 0 : file.more,
          children: new Map<string, Node>(),
        };
        level.set(key, node);
        if (marksNoSeries && !file.book.series && index === file.own) {
          node.noSeries = true;
        }
        level = node.children;
      });
    }
  }
  return rowsOf(tree, 0);
}

export type TreeNode = TreeRow & { children: TreeNode[] };

/** The rows as folders that hold what is below them. */
export function nestRows(rows: TreeRow[]) {
  const roots: TreeNode[] = [];
  const open: TreeNode[] = [];
  for (const row of rows) {
    const node: TreeNode = { ...row, children: [] };
    open.length = row.depth;
    (open.at(-1)?.children ?? roots).push(node);
    open.push(node);
  }
  return roots;
}

/** Each pattern that has no problem, else the one shown before. */
export function lastValid(
  previous: FilePatterns,
  patterns: FilePatterns,
): FilePatterns {
  const changed = patternKinds.filter(
    (kind) =>
      patterns[kind] !== previous[kind] && !checkPattern(kind, patterns[kind]),
  );
  if (changed.length === 0) return previous;
  const next = { ...previous };
  for (const kind of changed) next[kind] = patterns[kind];
  return next;
}
