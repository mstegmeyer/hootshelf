import { randomBytes } from "node:crypto";
import { deflateRawSync, constants as zlibConstants } from "node:zlib";
import { strToU8, unzipSync, type Zippable, zipSync } from "fflate";
import sharp from "sharp";

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A small image for covers. */
export const image = (format: "png" | "jpeg", color = "#6e2f2a") =>
  sharp({
    create: { width: 60, height: 90, channels: 3, background: color },
  })
    [format]()
    .toBuffer()
    .then((buffer) => new Uint8Array(buffer));

/**
 * Builds a minimal EPUB in memory. EPUB 3 marks roles and the cover with
 * refining metas and properties, EPUB 2 with attributes and a cover meta.
 */
export function buildEpub(
  options: {
    version?: 2 | 3;
    title?: string;
    authors?: string[];
    /** Creators that are not authors, such as a translator. */
    others?: string[];
    isbn?: string;
    language?: string;
    description?: string;
    subjects?: string[];
    date?: string;
    /** By a collection in EPUB 3 and by Calibre's metas in EPUB 2. */
    series?: { name: string; position: string };
    cover?: { data: Uint8Array; type: "image/png" | "image/jpeg" };
    encryption?: "fonts" | "drm";
    /** The chapter's body markup, inserted unescaped. */
    text?: string;
    /** Multi-chapter EPUB content with an EPUB 3 navigation document (TOC). */
    chapters?: {
      href: string;
      title: string;
      body: string;
      /** Contents entries below the chapter's own, each at an id in its body. */
      parts?: { id: string; title: string }[];
    }[];
    /** More files, each with an id that `spine` can name. */
    files?: { id: string; href: string; type: string; text: string }[];
    /** More spine entries: ids of `files`, or of no manifest item or file. */
    spine?: string[];
    /** Hrefs of manifest items that are also in the spine, without a file. */
    spineHrefs?: string[];
  } = {},
) {
  const version = options.version ?? 3;
  const creators = [
    ...(options.authors ?? []).map((name, i) =>
      version === 3
        ? `<dc:creator id="aut${i}">${escapeXml(name)}</dc:creator><meta refines="#aut${i}" property="role" scheme="marc:relators">aut</meta><meta refines="#aut${i}" property="file-as">${escapeXml(name)}</meta>`
        : `<dc:creator opf:role="aut">${escapeXml(name)}</dc:creator>`,
    ),
    ...(options.others ?? []).map((name, i) =>
      version === 3
        ? `<dc:creator id="trl${i}">${escapeXml(name)}</dc:creator><meta refines="#trl${i}" property="role" scheme="marc:relators">trl</meta>`
        : `<dc:creator opf:role="trl">${escapeXml(name)}</dc:creator>`,
    ),
  ].join("");
  const coverExt = options.cover?.type === "image/png" ? "png" : "jpg";
  const chapters = options.chapters ?? [
    {
      href: "text/chapter.xhtml",
      title: "Chapter",
      body: options.text ?? "<p>Once upon a time.</p>",
    },
  ];
  const chapterManifest = chapters
    .map(
      (ch, i) =>
        `<item id="${i === 0 ? "text" : `ch${i}`}" href="${ch.href}" media-type="application/xhtml+xml"/>`,
    )
    .join("");
  const chapterSpine = chapters
    .map((_, i) => `<itemref idref="${i === 0 ? "text" : `ch${i}`}"/>`)
    .join("");
  const navManifest = options.chapters
    ? `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`
    : "";
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" xmlns:opf="http://www.idpf.org/2007/opf" version="${version}.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:3b1f6a2e-8a5c-4d4e-9b8a-1c2d3e4f5a6b</dc:identifier>
${options.isbn ? `<dc:identifier>urn:isbn:${options.isbn}</dc:identifier>` : ""}
${options.title === undefined ? "" : `<dc:title>${escapeXml(options.title)}</dc:title>`}
${creators}
${options.language ? `<dc:language>${options.language}</dc:language>` : ""}
${options.description ? `<dc:description>${escapeXml(options.description)}</dc:description>` : ""}
${(options.subjects ?? []).map((subject) => `<dc:subject>${escapeXml(subject)}</dc:subject>`).join("")}
${options.date ? `<dc:date>${options.date}</dc:date>` : ""}
<dc:publisher>Kept Publisher</dc:publisher>
${
  options.series
    ? version === 3
      ? `<meta property="belongs-to-collection" id="c1">${escapeXml(options.series.name)}</meta><meta refines="#c1" property="collection-type">series</meta><meta refines="#c1" property="group-position">${options.series.position}</meta>`
      : `<meta name="calibre:series" content="${escapeXml(options.series.name)}"/><meta name="calibre:series_index" content="${options.series.position}"/>`
    : ""
}
${options.cover && version === 2 ? `<meta name="cover" content="cover-img"/>` : ""}
</metadata>
<manifest>
${navManifest}
${chapterManifest}
<item id="font" href="fonts/serif.otf" media-type="font/otf"/>
${(options.files ?? []).map((file) => `<item id="${file.id}" href="${file.href}" media-type="${file.type}"/>`).join("")}
${(options.spineHrefs ?? []).map((href, i) => `<item id="extra${i}" href="${href}" media-type="application/xhtml+xml"/>`).join("")}
${options.cover ? `<item id="cover-img" href="images/cover.${coverExt}" media-type="${options.cover.type}"${version === 3 ? ` properties="cover-image"` : ""}/>` : ""}
</manifest>
<spine>${chapterSpine}${[...(options.spine ?? []), ...(options.spineHrefs ?? []).map((_, i) => `extra${i}`)].map((idref) => `<itemref idref="${idref}"/>`).join("")}</spine>
</package>`;

  const encryptedFile =
    options.encryption === "drm"
      ? `OEBPS/${chapters[0]?.href ?? "text/chapter.xhtml"}`
      : "OEBPS/fonts/serif.otf";
  const algorithm =
    options.encryption === "drm"
      ? "http://www.w3.org/2001/04/xmlenc#aes128-cbc"
      : "http://www.idpf.org/2008/embedding";

  const chapterFiles: Zippable = Object.fromEntries(
    chapters.map((ch) => [
      `OEBPS/${ch.href}`,
      strToU8(
        `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(ch.title)}</title></head><body>${ch.body}</body></html>`,
      ),
    ]),
  );

  const navFile: Zippable = options.chapters
    ? {
        "OEBPS/nav.xhtml": strToU8(
          `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol>${options.chapters.map((ch) => `<li><a href="${ch.href}">${escapeXml(ch.title)}</a>${ch.parts ? `<ol>${ch.parts.map((part) => `<li><a href="${ch.href}#${part.id}">${escapeXml(part.title)}</a></li>`).join("")}</ol>` : ""}</li>`).join("")}</ol></nav></body></html>`,
        ),
      }
    : {};

  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(
      `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    ),
    ...(options.encryption && {
      "META-INF/encryption.xml": strToU8(
        `<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/><enc:CipherData><enc:CipherReference URI="${encryptedFile}"/></enc:CipherData></enc:EncryptedData></encryption>`,
      ),
    }),
    "OEBPS/content.opf": strToU8(opf),
    ...navFile,
    ...chapterFiles,
    ...Object.fromEntries(
      (options.files ?? []).map(({ href, text }) => [
        `OEBPS/${href}`,
        strToU8(text),
      ]),
    ),
    "OEBPS/fonts/serif.otf": strToU8("not really a font"),
    ...(options.cover && {
      [`OEBPS/images/cover.${coverExt}`]: [options.cover.data, { level: 0 }],
    }),
  };
  return zipSync(files);
}

/** An EPUB with `megabytes` of images, which hardly get smaller when packed. */
export function largeEpub(title: string, megabytes: number) {
  const files: Zippable = unzipSync(buildEpub({ title }));
  for (let index = 0; index < megabytes; index++) {
    files[`OEBPS/images/${index}.jpg`] = [randomBytes(1024 ** 2), { level: 1 }];
  }
  return zipSync(files);
}

/** An EPUB with `extra` more small entries. */
export function epubWithEntries(title: string, extra: number) {
  const files: Zippable = unzipSync(buildEpub({ title }));
  for (let index = 0; index < extra; index++) {
    files[`OEBPS/junk/${index}.bin`] = new Uint8Array(1);
  }
  return zipSync(files);
}

/**
 * An EPUB whose table of contents names one stored entry of `bytes` bytes
 * `times` times, each time with an unpacked size of 0.
 */
export function epubWithSharedEntry(
  title: string,
  bytes: number,
  times: number,
) {
  const nameOf = (index: number) =>
    `OEBPS/shared/${String(index).padStart(5, "0")}`;
  const zip = Buffer.from(
    zipSync({
      ...unzipSync(buildEpub({ title })),
      [nameOf(0)]: [new Uint8Array(bytes), { level: 0 }],
    }),
  );
  const end = zip.length - 22;
  const directory = zip.readUInt32LE(end + 16);
  const record = zip.subarray(zip.lastIndexOf(nameOf(0)) - 46, end);
  const copies = Array.from({ length: times - 1 }, (_, index) => {
    const copy = Buffer.from(record);
    copy.writeUInt32LE(0, 24);
    copy.write(nameOf(index + 1), 46);
    return copy;
  });
  const tail = Buffer.from(zip.subarray(end));
  const count = zip.readUInt16LE(end + 10) + copies.length;
  tail.writeUInt16LE(count, 8);
  tail.writeUInt16LE(count, 10);
  tail.writeUInt32LE(end - directory + copies.length * record.length, 12);
  return new Uint8Array(Buffer.concat([zip.subarray(0, end), ...copies, tail]));
}

/**
 * A ZIP bomb: an EPUB with one more entry of `unpacked` zero bytes, deflated
 * honestly at about 1000 to 1 without holding the zeros in memory.
 */
export function zipBombEpub(title: string, unpacked: number) {
  const chunk = 1024 * 1024;
  // A non-final deflate stream of a megabyte of zeros that ends on a byte
  // boundary, so copies of it can follow one another.
  const zeros = deflateRawSync(new Uint8Array(chunk), {
    level: 9,
    finishFlush: zlibConstants.Z_SYNC_FLUSH,
  });
  const copies = Math.ceil(unpacked / chunk);
  // An empty final block with fixed codes ends the stream.
  const bomb = Buffer.concat([
    ...Array(copies).fill(zeros),
    Buffer.from([3, 0]),
  ]);
  const entries = Object.entries(unzipSync(buildEpub({ title }))).map(
    ([name, data]) => ({ name, data, method: 0, size: data.length }),
  );
  entries.push({
    name: "OEBPS/bomb.bin",
    data: bomb,
    method: 8,
    size: copies * chunk,
  });
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(entry.method, 8);
    local.writeUInt32LE(entry.data.length, 18);
    local.writeUInt32LE(entry.size, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(entry.method, 10);
    central.writeUInt32LE(entry.data.length, 20);
    central.writeUInt32LE(entry.size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, Buffer.from(entry.data));
    centrals.push(central, name);
    offset += local.length + name.length + entry.data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

/** A minimal PDF; nothing is read from it. */
export const buildPdf = (text = "A book") =>
  strToU8(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n% ${text}\ntrailer<</Root 1 0 R>>\n%%EOF\n`,
  );
