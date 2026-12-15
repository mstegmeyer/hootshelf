import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, lstat, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

/** A free name in `folder` for a copy that becomes `<folder>/…` when complete. */
export const movingPath = (folder: string) =>
  join(folder, `.moving-${randomUUID()}`);

const fsErrorCode = (error: unknown) =>
  error && typeof error === "object" && "code" in error
    ? (error as { code?: unknown }).code
    : undefined;

/** Verifies every entry in `from` was copied to `to` with matching type and size. */
async function verifyCopy(from: string, to: string): Promise<void> {
  const src = await lstat(from);
  const dst = await lstat(to);
  if (src.isDirectory()) {
    if (!dst.isDirectory()) {
      throw new Error(`Copy verification failed: ${to} is not a directory`);
    }
    for (const name of await readdir(from)) {
      await verifyCopy(join(from, name), join(to, name));
    }
    return;
  }
  if (src.isSymbolicLink()) {
    if (!dst.isSymbolicLink()) {
      throw new Error(`Copy verification failed: ${to} is not a symlink`);
    }
    return;
  }
  if (!dst.isFile() || dst.size !== src.size) {
    throw new Error(
      `Copy verification failed: ${to} size ${dst.size} != ${src.size}`,
    );
  }
}

/**
 * Moves a file or directory from `from` to `to`. Tries an atomic `rename`
 * first and falls back on `EXDEV` to a copy under a temporary `.moving-*`
 * name beside `to`, verified and then renamed into place, so staging or a
 * bind-mounted `_import` works across filesystems and a stop during the
 * copy leaves nothing under the real name.
 */
export async function movePath(
  from: string,
  to: string,
  io: { rename?: typeof rename; cp?: typeof cp } = {},
): Promise<void> {
  try {
    await (io.rename ?? rename)(from, to);
    return;
  } catch (error) {
    if (fsErrorCode(error) !== "EXDEV") throw error;
  }
  if (existsSync(to)) {
    throw Object.assign(new Error(`EEXIST: ${to} already exists`), {
      code: "EEXIST",
    });
  }
  const moving = movingPath(dirname(to));
  try {
    await (io.cp ?? cp)(from, moving, {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
    await verifyCopy(from, moving);
    await rename(moving, to);
  } catch (error) {
    await rm(moving, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  await rm(from, { recursive: true, force: true });
}
