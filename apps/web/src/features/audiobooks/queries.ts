import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import type { BookDetail, FileDetail } from "../books/queries";

/** The book's audiobook: its one file of format "audio", if it has one. */
export const audiobookOf = (book: BookDetail): FileDetail | undefined =>
  book.files.find((file) => file.format === "audio");

/** What waits in the server's import folder; read afresh each time. */
export const importQuery = queryOptions({
  queryKey: ["audiobooks", "import"],
  queryFn: async () => (await unwrap(api.audiobooks.import.$get())).items,
  gcTime: 0,
});

/** Reads a staged audiobook: an import entry or a finished upload. */
export const stageAudiobook = (id: string) =>
  unwrap(api.audiobooks.staged[":id"].$get({ param: { id } }));

export type StagedAudiobook = Awaited<ReturnType<typeof stageAudiobook>>;
