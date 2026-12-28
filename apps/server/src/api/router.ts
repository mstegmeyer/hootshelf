import { OpenAPIHono, type z } from "@hono/zod-openapi";
import type { Auth } from "../auth.ts";
import type { Deps } from "../deps.ts";
import type { KeyCaller } from "../features/api-keys/service.ts";
import { type ErrorCode, errorBody, errorCodes } from "./errors.ts";

type Session = Auth["$Infer"]["Session"];
export type SessionUser = Session["user"];

type ApiKey = KeyCaller["apiKey"];

export type PublicEnv = {
  Variables: Deps & { user: SessionUser | null; apiKey?: ApiKey };
};

/** Routes behind the session guard: `c.var.user` is always set. */
export type AppEnv = {
  Variables: Deps & { user: SessionUser; apiKey?: ApiKey };
};

/**
 * The code of a rule a schema checks itself: a custom issue names it as
 * `params.code`, e.g. `invalid_isbn`.
 */
function ruleCode(issues: z.core.$ZodIssue[]): ErrorCode | undefined {
  for (const issue of issues) {
    const code: unknown = issue.code === "custom" ? issue.params?.code : null;
    if (errorCodes.includes(code as ErrorCode)) return code as ErrorCode;
  }
  return undefined;
}

const defaultHook = (
  result: { success: true } | { success: false; error: z.ZodError },
  c: { json: (body: unknown, status: 400) => Response },
) => {
  if (!result.success) {
    const message = result.error.issues
      .map((i) =>
        i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message,
      )
      .join("; ");
    const code = ruleCode(result.error.issues) ?? "validation_failed";
    return c.json(errorBody(code, message), 400);
  }
};

export const createRouter = () => new OpenAPIHono<AppEnv>({ defaultHook });

export const createPublicRouter = () =>
  new OpenAPIHono<PublicEnv>({ defaultHook });
