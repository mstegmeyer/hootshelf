import { z } from "@hono/zod-openapi";

export const WishId = z.string().openapi({ description: "The wish's id" });

export const MarkBody = z.object({
  markId: z
    .string()
    .regex(/^[A-Za-z0-9-]{16,64}$/)
    .openapi({
      description:
        "Made by the client, which keeps it to take the mark back. Sending the same one again changes nothing.",
    }),
});

export const UndoQuery = z.object({
  undo: z.enum(["true", "false"]).optional().openapi({
    description:
      "Only take back one's own mark: 409 `already_taken` when the book is marked by somebody else by now",
  }),
});

export const MarkState = z.enum(["taken", "mine"]).nullable();
