import type { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { errorBody } from "../../api/errors.ts";
import type { Catalogues } from "../../config.ts";
import type { Passes, PassTarget } from "../api-keys/passes.ts";
import type { KeyAccess } from "../api-keys/service.ts";
import { inTurn } from "../files/turns.ts";
import { type Api, Refusal } from "./api.ts";

/** Whom a tool acts for, and the address the server is reached under. */
export type Caller = {
  api: Api;
  access: KeyAccess;
  address: string;
  /** A pass of the caller's key, for one upload, file or cover. */
  issuePass(target: PassTarget): ReturnType<Passes["issue"]>;
  /** The book catalogues as the settings have them. */
  catalogues(): Catalogues;
};

export type Tool = {
  name: string;
  writes: boolean;
  register(server: McpServer, caller: Caller): void;
};

/** The answer of a tool that shows pictures, each a JPEG, after its data. */
export class Illustrated {
  readonly data: object;
  readonly pictures: Uint8Array[];

  constructor(data: object, pictures: Uint8Array[]) {
    this.data = data;
    this.pictures = pictures;
  }
}

function answer(result: object) {
  const { data, pictures } =
    result instanceof Illustrated ? result : { data: result, pictures: [] };
  return {
    content: [
      { type: "text" as const, text: JSON.stringify(data) },
      ...pictures.map((picture) => ({
        type: "image" as const,
        mimeType: "image/jpeg",
        data: Buffer.from(picture).toString("base64"),
      })),
    ],
  };
}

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

/**
 * `input` as the library is to see it: described for `tools/list`, not checked.
 * It would answer a failed check itself, in plain text and past our log.
 */
const describedOnly = <S extends z.ZodObject>(input: S) => ({
  "~standard": {
    ...input["~standard"],
    validate: (value: unknown) => ({ value }),
  },
});

async function parse<S extends z.ZodObject>(input: S, args: unknown) {
  const parsed = await input.safeParseAsync(args);
  if (parsed.success) return parsed.data;
  throw new Refusal(
    "validation_failed",
    parsed.error.issues
      .map((i) =>
        i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message,
      )
      .join("; "),
  );
}

export function defineTool<S extends z.ZodObject>({
  name,
  description,
  input,
  writes,
  destructive = false,
  run,
}: {
  name: string;
  description: string;
  input: S;
  writes: boolean;
  /** Whether it can delete something of the person's. */
  destructive?: boolean;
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
          inputSchema: describedOnly(input),
          annotations: { readOnlyHint: !writes, destructiveHint: destructive },
        },
        async (args) => {
          try {
            const parsed = await parse(input, args);
            const work = () => run(caller, parsed);
            const { bookId } = parsed;
            // Clients call tools side by side, and a check made before a write
            // must still hold for it. The API takes turns under the bare id.
            return answer(
              await (writes && bookId ? inTurn(`mcp:${bookId}`, work) : work()),
            );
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
