import { queryOptions } from "@tanstack/react-query";
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

/** What waits in the server's import folder; read afresh each time. */
export const importQuery = queryOptions({
  queryKey: queryKeys.uploads.import(),
  queryFn: async () => (await unwrap(api.uploads.import.$get())).items,
  gcTime: 0,
});

const readUpload = (id: string) =>
  unwrap(api.uploads[":id"].$get({ param: { id } }));

/** A finished upload: the e-book or audiobook it holds, under its id. */
export type Staged = NonNullable<
  Awaited<ReturnType<typeof readUpload>>["contents"]
> & { id: string };
export type StagedEbook = Extract<Staged, { kind: "ebook" }>;
export type StagedAudiobook = Extract<Staged, { kind: "audiobook" }>;

/** Reads what a finished upload holds. */
export async function stage(id: string): Promise<Staged> {
  const { contents } = await readUpload(id);
  if (!contents) {
    throw new ApiError(409, "upload_incomplete", "The upload is not complete");
  }
  return { ...contents, id };
}

/** Starts an upload of an entry of the import folder and reads it. */
export async function stageImport(name: string) {
  const { id } = await unwrap(api.uploads.$post({ json: { import: name } }));
  return stage(id);
}
