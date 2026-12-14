import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { createMiddleware } from "hono/factory";
import { ApiError } from "../../api/errors.ts";
import type { AppEnv } from "../../api/router.ts";

export const demoMaxFileBytes = 20 * 1024 * 1024;
export const demoMaxTotalBytes = 1024 ** 3;

const isMissing = (error: unknown) =>
  error &&
  typeof error === "object" &&
  "code" in error &&
  (error as { code?: unknown }).code === "ENOENT";

async function sizeOf(dir: string): Promise<number> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  let total = 0;
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += await sizeOf(path);
    else if (entry.isFile()) {
      const info = await stat(path).catch((error) => {
        if (isMissing(error)) return null;
        throw error;
      });
      if (info) total += info.size;
    }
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

/**
 * In demo mode, 507 `demo_full` once the folders hold the demo's limit;
 * before the route reads the body, so it is not received for nothing.
 */
export const requireRoom = createMiddleware<AppEnv>(async (c, next) => {
  const { config, paths } = c.var;
  if (config.demo) {
    await assertRoom([paths.dataDir, paths.ebookDir, paths.audiobookDir]);
  }
  await next();
});
