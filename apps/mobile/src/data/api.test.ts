import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { createApi } from "./api.ts";

test("pulls the library from the server with a bearer token", async () => {
  const { app, setupAdmin } = createTestApp();
  const api = createApi(
    "http://server.test",
    await setupAdmin(),
    async (input, init) => await app.fetch(new Request(input, init)),
  );

  const instance = await (await api.instance.$get()).json();
  const [format] = instance.syncFormats;
  if (format === undefined) throw new Error("no sync format");
  const res = await api.sync.pull.$post({ json: { format } });

  expect(res.status).toBe(200);
  const { tables } = await res.json();
  expect(Object.keys(tables).length).toBeGreaterThan(0);
});

// Android's HTTP client stores answers otherwise, also those of an older server.
test("asks for no answer to be stored", async () => {
  let sent: Request | undefined;
  const api = createApi("http://server.test", "secret", async (input, init) => {
    sent = new Request(input, init);
    return Response.json({});
  });

  await api.reading.positions.$get({ query: {} });

  expect(sent?.headers.get("cache-control")).toBe("no-store");
  expect(sent?.headers.get("authorization")).toBe("Bearer secret");
  expect(new URL(sent?.url ?? "").searchParams.has("_")).toBe(false);
});
