import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";
import { setTimeout as wait } from "node:timers/promises";

/**
 * A server in front of `target` that passes on the requests `isSlow` picks,
 * such as "POST /api/v1/books", only after `ms`. Unlike a route of Playwright
 * it still does so when their page is gone.
 */
export async function startSlowProxy(
  target: string,
  isSlow: (request: string) => boolean,
  ms: number,
) {
  const { hostname, port: targetPort } = new URL(target);
  const server = createServer(async (incoming, outgoing) => {
    const { method, url = "/", headers } = incoming;
    const body = await buffer(incoming);
    if (isSlow(`${method} ${url}`)) await wait(ms);
    request(
      { hostname, port: targetPort, path: url, method, headers },
      (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(outgoing);
      },
    )
      .on("error", () => outgoing.destroy())
      .end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://localhost:${port}`,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
