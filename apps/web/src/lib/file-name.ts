// The server keeps no original name, so a file is known by the last segment of
// its library path ("Herbert, Frank/Dune.epub" is "Dune.epub"); an audiobook's
// path is its only file, or else its folder, so that is the folder's name.
export function fileName(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? path;
}
