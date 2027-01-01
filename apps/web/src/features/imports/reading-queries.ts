import { api, unwrap } from "../../lib/api";

export type ReadingImportPreview = Awaited<
  ReturnType<typeof previewReadingCsv>
>;
export type ReadingImportRow = ReadingImportPreview["rows"][number];
export type ReadingImportApplyResult = Awaited<
  ReturnType<typeof applyReadingImport>
>;

export type ApplyRowDecision = {
  index: number;
  action: "skip" | "match" | "create";
  bookId?: string;
  isNew?: boolean;
};

export const previewReadingCsv = (csv: string) =>
  unwrap(api.imports.reading.$post({ json: { csv } }));

export const getReadingImport = (id: string) =>
  unwrap(api.imports.reading[":id"].$get({ param: { id } }));

export const lookupReadingImportBatch = (id: string, limit?: number) =>
  unwrap(
    api.imports.reading[":id"].lookup.$post({
      param: { id },
      json: limit ? { limit } : {},
    }),
  );

/** The rows in `keep` stay in the preview; with none of them it goes. */
export const applyReadingImport = (
  id: string,
  rows: ApplyRowDecision[],
  keep: number[],
) =>
  unwrap(
    api.imports.reading[":id"].apply.$post({
      param: { id },
      json: { rows, keep },
    }),
  );

export const discardReadingImport = (id: string) =>
  unwrap(api.imports.reading[":id"].$delete({ param: { id } }));
