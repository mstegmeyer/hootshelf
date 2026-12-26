import type { FilePatterns } from "@hootshelf/core";
import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

const fetchFilePatterns = () => unwrap(api["file-patterns"].$get());

export type FilePatternSettings = Awaited<ReturnType<typeof fetchFilePatterns>>;

export const filePatternsQuery = queryOptions({
  queryKey: queryKeys.filePatterns.all,
  queryFn: fetchFilePatterns,
  refetchInterval: (query) => (query.state.data?.moving ? 1000 : false),
});

export const previewMoves = (patterns: FilePatterns) =>
  unwrap(api["file-patterns"].moves.$post({ json: patterns }));

export const savePatterns = (patterns: FilePatterns) =>
  unwrap(api["file-patterns"].$put({ json: patterns }));
