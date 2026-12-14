/** Whether the Share / Open With action can run for an e-book file. */
export function canShareFile({
  reachable,
  downloaded,
  pending,
}: {
  reachable: boolean;
  downloaded: boolean;
  pending: boolean;
}): boolean {
  return (reachable || downloaded) && !pending;
}

/**
 * Resolves the local file URI to hand to the share sheet / Open With: uses the
 * downloaded copy on disk directly when present (working offline), otherwise
 * falls back to downloading from the server.
 */
export async function resolveShareUri(
  fileId: string,
  {
    localUri,
    download,
  }: {
    localUri: (fileId: string) => string | null;
    download: (fileId: string) => Promise<string>;
  },
): Promise<string> {
  const local = localUri(fileId);
  if (local !== null) return local;
  return download(fileId);
}
