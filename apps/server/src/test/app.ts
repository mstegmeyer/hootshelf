import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { createApp } from "../app.ts";
import { createAuth } from "../auth.ts";
import { loadConfig } from "../config.ts";
import { openDatabase } from "../db/client.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

/** A fresh app on an empty temporary database, with `env` as its settings. */
export function createTestApp(env: Record<string, string> = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "hootshelf-test-"));
  dirs.push(dataDir);
  const config = loadConfig({
    ...env,
    DATA_DIR: dataDir,
    EBOOK_DIR: join(dataDir, "ebook"),
    AUDIOBOOK_DIR: env.AUDIOBOOK_DIR ?? join(dataDir, "audiobook"),
  });
  const db = openDatabase(config.dataDir);
  const auth = createAuth(db, config);
  const app = createApp(db, auth, {
    ebookDir: config.ebookDir,
    audiobookDir: config.audiobookDir,
    buyLink: config.buyLink,
    demo: config.demo,
  });

  const request = (
    path: string,
    {
      body,
      token,
      ...init
    }: Omit<RequestInit, "body"> & { body?: unknown; token?: string } = {},
  ) =>
    app.request(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** Runs first-run setup and returns the admin's bearer token. */
  const setupAdmin = async (email = "admin@example.com") => {
    const res = await request("/api/v1/setup", {
      method: "POST",
      body: { name: "Admin", email, password: "password123" },
    });
    if (res.status !== 201) throw new Error(`setup failed: ${res.status}`);
    return res.headers.get("set-auth-token") ?? "";
  };

  const signIn = async (email: string, password: string) => {
    const res = await request("/api/v1/session", {
      method: "POST",
      body: { email, password, token: true },
    });
    const body = res.ok
      ? ((await res.clone().json()) as { token?: string })
      : null;
    return { res, token: body?.token ?? null };
  };

  /** Starts an upload as the user of `token` and returns its id. */
  const startUpload = async (token: string, from: { import?: string } = {}) => {
    const res = await request("/api/v1/uploads", {
      method: "POST",
      token,
      body: from,
    });
    if (res.status !== 201) throw new Error(`upload failed: ${res.status}`);
    return ((await res.json()) as { id: string }).id;
  };

  /**
   * Uploads the files, each in one piece, and returns the upload's id. A
   * refused piece throws with the error the server answered.
   */
  const upload = async (
    token: string,
    files: { name: string; bytes: Uint8Array }[],
  ) => {
    const id = await startUpload(token);
    for (const { name, bytes } of files) {
      const query = new URLSearchParams({
        name,
        offset: "0",
        total: String(bytes.length),
      });
      const res = await app.request(`/api/v1/uploads/${id}/files?${query}`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}` },
        body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
      });
      if (res.status !== 200) {
        throw Object.assign(new Error(`piece refused: ${res.status}`), {
          status: res.status,
          body: await res.json(),
        });
      }
    }
    return id;
  };

  return {
    app,
    auth,
    db,
    ebookDir: config.ebookDir,
    audiobookDir: config.audiobookDir,
    request,
    setupAdmin,
    signIn,
    startUpload,
    upload,
  };
}
