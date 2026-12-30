import type { createTestApp } from "./app.ts";
import { connectMcp } from "./mcp.ts";

/**
 * An API key, a pass issued from it and an app password of the person signed in
 * with `token`, and the status each gets now. Ask once: the pass sends the
 * first piece of its upload.
 */
export async function personalAccess(
  { app, request, startUpload }: ReturnType<typeof createTestApp>,
  token: string,
  email: string,
) {
  const create = async (kind: string, body: object) => {
    const res = await request(`/api/v1/account/${kind}`, {
      method: "POST",
      token,
      body,
    });
    return ((await res.json()) as { secret: string }).secret;
  };
  const key = await create("api-keys", { name: "Agent", access: "write" });
  const appPassword = await create("app-passwords", { name: "Reader" });
  const upload = await startUpload(token);
  const { call } = await connectMcp(app, key);
  const { data } = await call("start_upload", { uploadId: upload });
  const basic = Buffer.from(`${email}:${appPassword}`).toString("base64");

  return async () => ({
    apiKey: (await request("/api/v1/books", { token: key })).status,
    pass: (
      await app.request(
        `/api/v1/uploads/${upload}/files?name=a.epub&offset=0&total=1`,
        {
          method: "PUT",
          headers: { authorization: `Bearer ${data.pass}` },
          body: "x",
        },
      )
    ).status,
    appPassword: (
      await app.request("/opds", {
        headers: { authorization: `Basic ${basic}` },
      })
    ).status,
  });
}

export const working = { apiKey: 200, pass: 200, appPassword: 200 };
export const revoked = { apiKey: 401, pass: 401, appPassword: 401 };
