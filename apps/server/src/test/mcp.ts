import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { FetchApp } from "../features/mcp/api.ts";

/** An MCP client of the app's `/mcp`, signed in with `secret`. */
export async function connectMcp(app: { request: FetchApp }, secret: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
      fetch: async (url, init) => app.request(new Request(url, init)),
      requestInit: { headers: { authorization: `Bearer ${secret}` } },
    }),
  );
  const call = async (name: string, args: object = {}) => {
    const result = await client.callTool({
      name,
      arguments: args as Record<string, unknown>,
    });
    const [part, ...pictures] = result.content;
    if (part?.type !== "text") throw new Error("not a text answer");
    return {
      isError: result.isError === true,
      // biome-ignore lint/suspicious/noExplicitAny: each tool answers its own shape
      data: JSON.parse(part.text) as any,
      pictures: pictures.length ? pictures : undefined,
    };
  };
  return { client, call };
}
