import { createRoute, z } from "@hono/zod-openapi";
import { isPlayerSetting, skipLengths } from "@hootshelf/core";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { changePlayerSettings, readPlayerSettings } from "./service.ts";

const changedAt = z.number().int().min(0).openapi({
  description: "When the person made the change, in milliseconds",
});

const setting = <T extends z.ZodType>(value: T) =>
  z.object({ value, changedAt }).optional();

// Plain types in the answer, so that a value added later breaks no client.
const PlayerSettings = z
  .object({
    rate: setting(z.number()),
    skipBack: setting(z.number().int()),
    skipForward: setting(z.number().int()),
    rewind: setting(z.boolean()),
    shake: setting(z.boolean()),
  })
  .openapi("PlayerSettings");

const rate = z
  .number()
  .refine((value) => isPlayerSetting("rate", value))
  .openapi({ description: "0.5 to 2 in steps of 0.05" });
const skipLength = z
  .number()
  .refine((value) => skipLengths.includes(value))
  .openapi({ description: `In seconds: ${skipLengths.join(", ")}` });

const PlayerSettingsChange = z.object({
  rate: setting(rate),
  skipBack: setting(skipLength),
  skipForward: setting(skipLength),
  rewind: setting(z.boolean()),
  shake: setting(z.boolean()),
});

const Answer = z.object({
  settings: PlayerSettings.openapi({
    description: "What the person has set; what is absent has its default",
  }),
  serverTime: z.number().int().openapi({
    description:
      "The server's now, in milliseconds, for a device to tell how far its own clock is off",
  }),
});

export const playerSettingsRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Account"],
      summary: "The signed-in user's audiobook player settings",
      responses: { 200: json(Answer, "What is stored"), ...errors },
    }),
    (c) =>
      c.json(
        {
          settings: readPlayerSettings(c.var.db, c.var.user.id),
          serverTime: c.var.clock.now(),
        },
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/",
      tags: ["Account"],
      summary: "Change audiobook player settings",
      description:
        "Each setting keeps its own `changedAt`, and the later one wins, so a request that arrives late changes nothing. A time in the future counts as now: a device whose clock is off adds the difference to `serverTime` first. Settings the server does not know are ignored. The answer is what is stored afterwards, and repeating a request changes nothing.",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: PlayerSettingsChange } },
        },
      },
      responses: { 200: json(Answer, "What is stored"), ...errors },
    }),
    (c) =>
      c.json(
        {
          settings: changePlayerSettings(
            c.var.db,
            c.var.user.id,
            c.req.valid("json"),
            c.var.clock,
          ),
          serverTime: c.var.clock.now(),
        },
        200,
      ),
  );
