import type { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { errorBody } from "../../api/errors.ts";
import type { KeyAccess } from "../api-keys/service.ts";
import { type Api, Refusal } from "./api.ts";

/** Whom a tool acts for, and the address the server is reached under. */
export type Caller = { api: Api; access: KeyAccess; address: string };

export type Tool = {
  name: string;
  writes: boolean;
  register(server: McpServer, caller: Caller): void;
};

const answer = (data: object) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});

function failure(error: unknown) {
  if (error instanceof Refusal) {
    const { code, message, details } = error;
    return {
      ...answer({ error: { code, message, ...details } }),
      isError: true,
    };
  }
  console.error(error);
  return {
    ...answer(errorBody("internal", "Internal server error")),
    isError: true,
  };
}

export function defineTool<S extends z.ZodObject>({
  name,
  description,
  input,
  writes,
  run,
}: {
  name: string;
  description: string;
  input: S;
  writes: boolean;
  run(caller: Caller, input: z.infer<S>): Promise<object>;
}): Tool {
  return {
    name,
    writes,
    register(server, caller) {
      server.registerTool(
        name,
        {
          description,
          // The library cannot infer the callback from a generic schema.
          inputSchema: input as z.ZodObject,
          annotations: { readOnlyHint: !writes, destructiveHint: false },
        },
        async (args) => {
          try {
            return answer(await run(caller, args as z.infer<S>));
          } catch (error) {
            return failure(error);
          }
        },
      );
    },
  };
}

/** The answer of a tool that changed nothing and needs the person's say. */
export function asks(
  reason: string,
  message: string,
  details: object = {},
): { done: false; reason: string; message: string } {
  return { done: false, reason, message, ...details };
}
