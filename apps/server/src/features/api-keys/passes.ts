import { hashSecret, randomSecret } from "../../api/secret.ts";
import type { Clock } from "../../clock.ts";
import { apiRoot } from "./limits.ts";

/** The one upload, stored file or book's cover that a pass opens. */
export type PassTarget =
  { upload: string } | { file: string } | { cover: string };

export const passPrefix = "hootpass_";
export const passLifetimeMs = 60 * 60 * 1000;
const secretLength = 32;

type Pass = { keyId: string; target: PassTarget; expiresAt: number };

export type Passes = ReturnType<typeof createPasses>;

/** Passes live in memory, so a restart ends them all. */
export function createPasses(clock: Clock) {
  const passes = new Map<string, Pass>();
  const ended = (pass: Pass) => pass.expiresAt <= clock.now();
  return {
    issue(keyId: string, target: PassTarget) {
      for (const [hash, pass] of passes) {
        if (ended(pass)) passes.delete(hash);
      }
      const secret = passPrefix + randomSecret(secretLength);
      const expiresAt = clock.now() + passLifetimeMs;
      passes.set(hashSecret(secret), { keyId, target, expiresAt });
      return { secret, expiresAt };
    },
    find(secret: string) {
      const pass = passes.get(hashSecret(secret));
      if (!pass || ended(pass)) return null;
      return { keyId: pass.keyId, target: pass.target };
    },
  };
}

/** Whether a pass for `target` may send this request, `path` as `keyMay` takes it. */
export function passMay(
  target: PassTarget,
  method: string,
  path: string,
): boolean {
  if ("upload" in target) {
    return (
      method === "PUT" && path === `${apiRoot}/uploads/${target.upload}/files`
    );
  }
  if ("cover" in target) {
    return (
      method === "PUT" && path === `${apiRoot}/books/${target.cover}/cover`
    );
  }
  const file = `${apiRoot}/files/${target.file}`;
  const tracks = `${file}/tracks/`;
  return (
    (method === "GET" || method === "HEAD") &&
    (path === file ||
      (path.startsWith(tracks) && /^\d+$/.test(path.slice(tracks.length))))
  );
}
