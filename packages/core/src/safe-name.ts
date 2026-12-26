// Characters Windows, macOS or Linux do not allow in names, and controls.
// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is removed
const forbidden = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;
// Windows' devices, and the folder a NAS makes, which is removed as its own.
const reserved = /^(((con|prn|aux|nul|com\d|lpt\d)(\..*)?)|@eadir)$/i;
const maxNameLength = 100;
export const unknownAuthor = "Unknown author";

/** A file or folder name that every common file system accepts. */
export function safeName(text: string) {
  let name = text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(forbidden, "_")
    .trim();
  name = [...name].slice(0, maxNameLength).join("");
  // No hidden files, and Windows drops trailing dots and spaces.
  name = name.replace(/^[.\s]+|[.\s]+$/g, "");
  if (reserved.test(name)) name = `${name}_`;
  return name || "_";
}
