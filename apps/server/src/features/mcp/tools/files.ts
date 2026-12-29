import { safeName } from "@hootshelf/core";
import { z } from "zod";
import { apiRoot } from "../../api-keys/limits.ts";
import { maxPieceBytes } from "../../uploads/service.ts";
import { type Api, Refusal, unwrap } from "../api.ts";
import { uploadId } from "../inputs.ts";
import { defineTool } from "../tool.ts";
import { heldFiles, readUpload } from "../uploads.ts";

export const needsTerminal =
  "It needs a terminal that can run commands; in a chat app without one, tell the person to use the web app.";

export const isoTime = (time: number) => new Date(time).toISOString();

/** A redirect ends the command, or it would report success with nothing done. */
export const noRedirect = "-L --max-redirs 0";

/** Ends a script unless `$f` is a file it can send. */
export const assertReadable = `[ -f "$f" ] && [ -r "$f" ] && [ -s "$f" ] || { echo "not a readable file, or empty: $f" >&2; exit 1; }`;

/** Takes no text from outside: the agent's shell runs it. */
const script = (pass: string, address: string) => `f='PATH_TO_FILE'; o=0
${assertReadable}
size=$(wc -c < "$f" | tr -d ' ')
while [ "$o" -lt "$size" ]; do
  tail -c +$((o + 1)) "$f" | head -c ${maxPieceBytes} | curl -sS --fail-with-body ${noRedirect} -X PUT \\
    -H "Authorization: Bearer ${pass}" -H "Content-Type: application/octet-stream" \\
    --url-query "name=$(basename "$f")" --url-query "offset=$o" --url-query "total=$size" \\
    --data-binary @- "${address}" || exit 1
  o=$((o + ${maxPieceBytes}))
done`;

export const pathNote =
  "Replace PATH_TO_FILE by the file's full path, and write every ' in it as '\\''.";
export const redirectNote =
  "If curl reports a redirect (error 47), the server's BASE_URL is not set to the address it is reached under, which the person has to change.";

const next = [
  "Run script with sh once per file; it needs curl 7.87 or newer.",
  pathNote,
  "An upload holds one e-book (EPUB or PDF), or the files of one audiobook: send all audio files before any VTT files.",
  `A file is sent under its own name. For an audiobook in several folders with the same file names, replace "name=$(basename "$f")" by the folder and name in single quotes, as in 'name=CD 1/01.mp3', with every ' written as '\\''.`,
  redirectNote,
  "files names what the upload holds: leave out what is complete, and to go on with a file that is not, set o to its size.",
  "If curl reports 401, call start_upload with this uploadId for a new pass.",
  "When all is sent, call look_up_book with this uploadId.",
  "Reading a large audiobook can take minutes, so if a call times out, wait and call again.",
  "With an audiobook, compare tracks there with the number of audio files you sent before you add it: a partly sent audiobook counts as complete and can only be replaced in the app.",
  "For the uploads after this one, call start_upload with instructions: false, which leaves this text out.",
].join(" ");

export const startUpload = defineTool({
  name: "start_upload",
  description: `Starts sending an e-book (EPUB or PDF) or an audiobook to the library: answers an address, a pass for one hour and a script for curl that sends the file's bytes. With uploadId it goes on with that upload, with a new pass. Nothing is in the library until add_book or add_to_book gets the uploadId; an upload that nothing touches for a day is deleted. ${needsTerminal}`,
  input: z.strictObject({
    uploadId: uploadId.optional().describe("The upload to go on with"),
    instructions: z
      .boolean()
      .default(true)
      .describe(
        "false leaves out next, which says how to send the files, once you have read it",
      ),
  }),
  writes: true,
  async run({ api, address, issuePass }, input) {
    const upload =
      input.uploadId === undefined
        ? {
            ...(await unwrap(api.uploads.$post({ json: {} }))),
            files: [],
          }
        : await readUpload(api, input.uploadId);
    const { secret, expiresAt } = issuePass({ upload: upload.id });
    const url = `${address}${apiRoot}/uploads/${upload.id}/files`;
    return {
      uploadId: upload.id,
      address: url,
      pass: secret,
      expiresAt: isoTime(expiresAt),
      pieceBytes: maxPieceBytes,
      files: heldFiles(upload.files),
      script: script(secret, url),
      next: input.instructions ? next : undefined,
    };
  },
});

/** A title as a file name, without anything a shell or a disk would read. */
const fileName = (title: string) =>
  safeName(
    title.replace(/[^\p{L}\p{M}\p{N} .,_-]/gu, " ").replace(/^[-.\s]+/, ""),
  );

/** The ending of a track, by the type it is sent with. */
async function trackEnding(api: Api, fileId: string, position: number) {
  const res = await api.files[":fileId"].tracks[":position"].$get({
    param: { fileId, position: String(position) },
  });
  if (!res.ok) await unwrap(Promise.resolve(res));
  await res.body?.cancel();
  return res.headers.get("content-type") === "audio/mpeg" ? "mp3" : "m4b";
}

async function filesOf(api: Api, fileId: string) {
  const param = { fileId };
  const info = await unwrap(api.files[":fileId"].info.$get({ param }));
  if (info.missing) {
    throw new Refusal(
      "file_missing",
      "The file is missing on the server's disk, so it cannot be fetched. Tell the person",
    );
  }
  if (info.format !== "audio") {
    const book = await unwrap(
      api.books[":id"].$get({ param: { id: info.bookId } }),
    );
    const file = book.files.find((it) => it.id === info.id);
    return {
      id: info.id,
      files: [
        {
          name: `${fileName(info.title)}.${info.format}`,
          path: `${apiRoot}/files/${info.id}`,
          size: file?.size ?? 0,
        },
      ],
      neutral: `book.${info.format}`,
    };
  }
  const { tracks } = await unwrap(
    api.files[":fileId"].tracks.$get({ param: { fileId: info.id } }),
  );
  const digits = Math.max(2, String(tracks.length).length);
  const files = [];
  const endings = [];
  for (const track of tracks) {
    const ending = await trackEnding(api, info.id, track.position);
    const number = String(track.position + 1).padStart(digits, "0");
    endings.push(ending);
    files.push({
      name: `${number} ${fileName(track.title)}.${ending}`,
      path: track.url,
      size: track.size,
    });
  }
  return { id: info.id, files, neutral: `01.${endings[0]}` };
}

export const getDownload = defineTool({
  name: "get_download",
  description: `Gives what is needed to fetch a stored e-book or audiobook: the address of each file (an audiobook has one per track), a pass for them for one hour and an example command for curl. ${needsTerminal}`,
  input: z.strictObject({
    fileId: z.uuid().describe("The file's id, from the files of get_book"),
  }),
  writes: false,
  async run({ api, address, issuePass }, { fileId }) {
    const found = await filesOf(api, fileId);
    const { secret, expiresAt } = issuePass({ file: found.id });
    const files = found.files.map(({ name, path, size }) => ({
      name,
      address: `${address}${path}`,
      size,
    }));
    // The list comes last: a client that cuts a long answer keeps the pass.
    return {
      pass: secret,
      expiresAt: isoTime(expiresAt),
      // A neutral name: a title has no place in a command that a shell runs.
      example: `curl -f -sS ${noRedirect} -o "${found.neutral}" -H "Authorization: Bearer ${secret}" "${files[0]?.address}"`,
      files,
    };
  },
});
