import type { HttpBindings } from "@hono/node-server";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../api/router.ts";
import { extractClientAddress } from "../../auth.ts";
import {
  type BasicAuthRateLimiter,
  verifyKosyncKey,
} from "../app-passwords/service.ts";
import { pull, push } from "./service.ts";

type KosyncEnv = AppEnv & { Variables: { passwordId: string } };

const PushBody = z.object({
  document: z.string().min(1).max(64),
  progress: z.string().max(65536),
  percentage: z.number().min(0).max(1),
  device: z.string().max(200),
  device_id: z.string().max(200),
});

const clientAddress = (c: Context<KosyncEnv>) => {
  const env = c.env as Partial<HttpBindings> | undefined;
  return (
    extractClientAddress(
      c.req.raw.headers,
      env?.incoming?.socket.remoteAddress,
      c.var.config.trustProxy,
    ) ?? "unknown"
  );
};

/**
 * KOReader's progress sync protocol ("kosync"), mounted at `/kosync`: the
 * calls of its `api.json`. It shows `message` when signing in fails.
 */
export function createKosyncRoutes(rateLimiter: BasicAuthRateLimiter) {
  const app = new Hono<KosyncEnv>();

  app.post("/users/create", (c) =>
    c.json({ message: "No registration here. Choose Login." }, 402),
  );

  app.use("*", async (c, next) => {
    const ip = clientAddress(c);
    const now = c.var.clock.now();
    const email = c.req.header("x-auth-user") ?? "";
    const key = c.req.header("x-auth-key") ?? "";
    const status = rateLimiter.check(ip, email, now);
    if (status.limited) {
      c.header("retry-after", String(status.retryAfterSeconds));
      return c.json({ message: "Too many tries. Wait a minute." }, 429);
    }
    const verified = verifyKosyncKey(c.var.db, c.var.clock, email, key);
    if (!verified) {
      if (key) rateLimiter.recordFailure(ip, email, now);
      return c.json(
        {
          message:
            "Wrong e-mail or app password. Check your typing, or create a new app password in Hootshelf.",
        },
        401,
      );
    }
    c.set("user", verified.user);
    c.set("passwordId", verified.passwordId);
    await next();
  });

  app.get("/users/auth", (c) => c.json({ authorized: "OK" }));

  app.put("/syncs/progress", async (c) => {
    const body = PushBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: "Invalid progress" }, 400);
    push(
      c.var.db,
      c.var.clock,
      { userId: c.var.user.id, passwordId: c.var.passwordId },
      body.data,
    );
    return c.json({
      document: body.data.document,
      timestamp: Math.floor(c.var.clock.now() / 1000),
    });
  });

  app.get("/syncs/progress/:document", async (c) =>
    c.json(
      await pull(
        c.var.db,
        c.var.paths.ebookDir,
        c.var.user.id,
        c.req.param("document"),
      ),
    ),
  );

  return app;
}
