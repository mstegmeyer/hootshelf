import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { ApiError } from "../../api/errors.ts";

export const demoMaxFileBytes = 20 * 1024 * 1024;
export const demoMaxTotalBytes = 1024 ** 3;

async function sizeOf(dir: string): Promise<number> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  let total = 0;
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += await sizeOf(path);
    else if (entry.isFile()) total += (await stat(path)).size;
  }
  return total;
}

export async function assertRoom(
  dirs: string[],
  limit = demoMaxTotalBytes,
): Promise<void> {
  let total = 0;
  for (const dir of dirs) total += await sizeOf(dir);
  if (total > limit) {
    throw new ApiError(507, "demo_full", "The demo has no room for more files");
  }
}
