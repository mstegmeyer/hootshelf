import { File, FileMode } from "expo-file-system";
import { unpackedSizes } from "../../data/epub-files.ts";

/** The unpacked size of each file in the EPUB at `uri`; empty when it cannot tell. */
export function fileSizes(uri: string): Map<string, number> {
  try {
    const handle = new File(uri).open(FileMode.ReadOnly);
    try {
      return unpackedSizes((offset, length) => {
        handle.offset = offset;
        return handle.readBytesSync(length);
      }, handle.size ?? 0);
    } finally {
      handle.close();
    }
  } catch (error) {
    console.warn(`Sizes of the files in ${uri} not read: ${error}`);
    return new Map();
  }
}
