// Characters Windows, macOS or Linux do not allow in names, and controls.
// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is removed
const forbidden = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;
// Windows' devices, and the folder a NAS makes, which is removed as its own.
const reserved = /^(((con|prn|aux|nul|com\d|lpt\d)(\..*)?)|@eadir)$/i;
const maxNameLength = 100;
// Linux allows 255 bytes, which an ending and a number have to fit into, too.
const maxNameBytes = 240;
export const unknownAuthor = "Unknown author";

/** How long the character is in UTF-8. */
function utf8Bytes(character: string) {
  const code = character.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

/** The start of the text that is short enough for a name, in whole characters. */
function cut(text: string) {
  let bytes = 0;
  return [...text]
    .slice(0, maxNameLength)
    .filter((character) => {
      bytes += utf8Bytes(character);
      return bytes <= maxNameBytes;
    })
    .join("");
}

/** A file or folder name that every common file system accepts, but for its length if `whole`. */
export function safeName(text: string, { whole = false } = {}) {
  const allowed = text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(forbidden, "_")
    .trim();
  let name = whole ? allowed : cut(allowed);
  // No hidden files, and Windows drops trailing dots and spaces.
  name = name.replace(/^[.\s]+|[.\s]+$/g, "");
  if (reserved.test(name)) name = `${name}_`;
  return name || "_";
}
