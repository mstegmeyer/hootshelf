import { ApiError } from "../../api/errors.ts";
import {
  type CatalogueId,
  type Catalogues,
  catalogueIds,
  defaultDnbCoversUrl,
} from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { deleteMeta, getMeta, setMeta } from "../../db/meta.ts";
import { dnb } from "../metadata/dnb.ts";
import { googleBooks } from "../metadata/google-books.ts";
import { openLibrary } from "../metadata/open-library.ts";
import { HttpStatusError, timeoutMs, userAgent } from "../metadata/source.ts";

const keys = {
  order: "catalogue.order",
  disabled: "catalogue.disabled",
  dnbFirstForGerman: "catalogue.dnbFirstForGerman",
  googleBooksApiKey: "catalogue.googleBooksApiKey",
  dnbCovers: "catalogue.dnbCovers",
} as const;

/** Known ISBN present in Open Library, Google Books, DNB and DNB covers. */
export const testIsbn = "9783257229530";

export type CatalogueStatus = "on" | "off" | "needs_key";
export type SettingSource = "env" | "database" | "none";

export type CatalogueEntry = {
  id: CatalogueId;
  enabled: boolean;
  status: CatalogueStatus;
};

export type CatalogueSettings = {
  catalogues: CatalogueEntry[];
  dnbFirstForGerman: boolean;
  googleBooksKey: {
    source: SettingSource;
    lastFour: string | null;
  };
  dnbCovers: {
    enabled: boolean;
    source: SettingSource;
  };
};

export type UpdateCataloguesInput = {
  order?: CatalogueId[];
  enabled?: Partial<Record<CatalogueId, boolean>>;
  dnbFirstForGerman?: boolean;
  googleBooksApiKey?: string | null;
  dnbCovers?: boolean;
};

export const testTargetIds = [...catalogueIds, "dnb_covers"] as const;
export type TestTargetId = (typeof testTargetIds)[number];

export const testStatuses = [
  "ok",
  "disabled",
  "no_key",
  "rate_limited",
  "timeout",
  "error",
] as const;
export type TestStatus = (typeof testStatuses)[number];

export type CatalogueTestResult = {
  id: TestTargetId;
  status: TestStatus;
  durationMs: number | null;
  httpStatus: number | null;
};

export type CatalogueTestReport = {
  isbn: string;
  results: CatalogueTestResult[];
};

const isCatalogueId = (value: unknown): value is CatalogueId =>
  typeof value === "string" &&
  (catalogueIds as readonly string[]).includes(value);

function parseOrder(raw: string | undefined): CatalogueId[] {
  if (!raw) return [...catalogueIds];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.length === catalogueIds.length &&
      parsed.every(isCatalogueId) &&
      new Set(parsed).size === catalogueIds.length
    ) {
      return parsed;
    }
  } catch {
    // Fall back to default order on malformed stored value.
  }
  return [...catalogueIds];
}

function parseDisabled(raw: string | undefined): Set<CatalogueId> {
  if (!raw) return new Set();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter(isCatalogueId));
    }
  } catch {
    // Fall back to all enabled on malformed stored value.
  }
  return new Set();
}

function readStored(db: Db) {
  const order = parseOrder(getMeta(db, keys.order));
  const disabled = parseDisabled(getMeta(db, keys.disabled));
  const rawGerman = getMeta(db, keys.dnbFirstForGerman);
  const dnbFirstForGerman =
    rawGerman === undefined ? true : rawGerman !== "false";
  const googleBooksApiKey = getMeta(db, keys.googleBooksApiKey) || null;
  const dnbCovers = getMeta(db, keys.dnbCovers) === "true";
  return { order, disabled, dnbFirstForGerman, googleBooksApiKey, dnbCovers };
}

/**
 * Effective catalogue settings for a lookup: environment variables take
 * precedence over values stored in the database.
 */
export function resolveCatalogues(db: Db, env: Catalogues): Catalogues {
  const stored = readStored(db);
  const enabled: Record<CatalogueId, boolean> = {
    openlibrary: !stored.disabled.has("openlibrary"),
    googlebooks: !stored.disabled.has("googlebooks"),
    dnb: !stored.disabled.has("dnb"),
  };
  return {
    ...env,
    googleBooksApiKey: env.googleBooksApiKey ?? stored.googleBooksApiKey,
    dnbCovers: env.dnbCovers ?? (stored.dnbCovers ? defaultDnbCoversUrl : null),
    order: stored.order,
    enabled,
    dnbFirstForGerman: stored.dnbFirstForGerman,
  };
}

export function getCatalogueSettings(
  db: Db,
  env: Catalogues,
): CatalogueSettings {
  const stored = readStored(db);
  const activeKey = env.googleBooksApiKey ?? stored.googleBooksApiKey;
  const keySource: SettingSource = env.googleBooksApiKey
    ? "env"
    : stored.googleBooksApiKey
      ? "database"
      : "none";
  const dnbCoversSource: SettingSource = env.dnbCovers
    ? "env"
    : stored.dnbCovers
      ? "database"
      : "none";

  const catalogues: CatalogueEntry[] = stored.order.map((id) => {
    const enabled = !stored.disabled.has(id);
    const status: CatalogueStatus = !enabled
      ? "off"
      : id === "googlebooks" && !activeKey
        ? "needs_key"
        : "on";
    return { id, enabled, status };
  });

  return {
    catalogues,
    dnbFirstForGerman: stored.dnbFirstForGerman,
    googleBooksKey: {
      source: keySource,
      lastFour: activeKey && activeKey.length >= 4 ? activeKey.slice(-4) : null,
    },
    dnbCovers: {
      enabled: dnbCoversSource !== "none",
      source: dnbCoversSource,
    },
  };
}

export function updateCatalogueSettings(
  db: Db,
  env: Catalogues,
  input: UpdateCataloguesInput,
  demo: boolean,
): CatalogueSettings {
  if (demo) {
    throw new ApiError(
      403,
      "demo_locked",
      "Catalogue settings cannot be changed in the demo",
    );
  }
  db.transaction(() => {
    if (input.order) {
      setMeta(db, keys.order, JSON.stringify(input.order));
    }
    if (input.enabled) {
      const disabled = parseDisabled(getMeta(db, keys.disabled));
      for (const id of catalogueIds) {
        const next = input.enabled[id];
        if (next === true) disabled.delete(id);
        else if (next === false) disabled.add(id);
      }
      setMeta(db, keys.disabled, JSON.stringify([...disabled]));
    }
    if (input.dnbFirstForGerman !== undefined) {
      setMeta(db, keys.dnbFirstForGerman, String(input.dnbFirstForGerman));
    }
    if (input.googleBooksApiKey !== undefined && !env.googleBooksApiKey) {
      const trimmed = input.googleBooksApiKey?.trim() ?? "";
      if (trimmed) setMeta(db, keys.googleBooksApiKey, trimmed);
      else deleteMeta(db, keys.googleBooksApiKey);
    }
    if (input.dnbCovers !== undefined && !env.dnbCovers) {
      if (input.dnbCovers) setMeta(db, keys.dnbCovers, "true");
      else deleteMeta(db, keys.dnbCovers);
    }
  });
  return getCatalogueSettings(db, env);
}

function classifyError(error: unknown): {
  status: "rate_limited" | "timeout" | "error";
  httpStatus: number | null;
} {
  if (error instanceof HttpStatusError) {
    return {
      status: error.status === 429 ? "rate_limited" : "error",
      httpStatus: error.status,
    };
  }
  if (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  ) {
    return { status: "timeout", httpStatus: null };
  }
  return { status: "error", httpStatus: null };
}

async function testSource(
  id: CatalogueId,
  resolved: Catalogues,
): Promise<CatalogueTestResult> {
  if (resolved.enabled && !resolved.enabled[id]) {
    return { id, status: "disabled", durationMs: null, httpStatus: null };
  }
  if (id === "googlebooks" && !resolved.googleBooksApiKey) {
    return { id, status: "no_key", durationMs: null, httpStatus: null };
  }
  const source =
    id === "openlibrary"
      ? openLibrary(resolved.openLibrary, resolved.openLibraryCovers)
      : id === "googlebooks"
        ? googleBooks(
            resolved.googleBooks,
            resolved.googleBooksApiKey as string,
          )
        : dnb(resolved.dnb, null);

  const start = performance.now();
  try {
    const found = await source.byIsbn(testIsbn);
    const durationMs = Math.round(performance.now() - start);
    return found
      ? { id, status: "ok", durationMs, httpStatus: null }
      : { id, status: "error", durationMs, httpStatus: null };
  } catch (error) {
    const durationMs = Math.round(performance.now() - start);
    return { id, ...classifyError(error), durationMs };
  }
}

async function testDnbCovers(
  resolved: Catalogues,
): Promise<CatalogueTestResult> {
  if (!resolved.dnbCovers) {
    return {
      id: "dnb_covers",
      status: "disabled",
      durationMs: null,
      httpStatus: null,
    };
  }
  const url = new URL(resolved.dnbCovers);
  url.searchParams.set("isbn", testIsbn);
  const start = performance.now();
  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "user-agent": userAgent },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const durationMs = Math.round(performance.now() - start);
    if (res.status === 429) {
      return {
        id: "dnb_covers",
        status: "rate_limited",
        durationMs,
        httpStatus: 429,
      };
    }
    const isImage = res.headers.get("content-type")?.startsWith("image/");
    if (res.status === 200 && isImage) {
      return { id: "dnb_covers", status: "ok", durationMs, httpStatus: null };
    }
    return {
      id: "dnb_covers",
      status: "error",
      durationMs,
      httpStatus: res.status,
    };
  } catch (error) {
    const durationMs = Math.round(performance.now() - start);
    return { id: "dnb_covers", ...classifyError(error), durationMs };
  }
}

export async function testCatalogues(
  db: Db,
  env: Catalogues,
  target?: TestTargetId,
): Promise<CatalogueTestReport> {
  const resolved = resolveCatalogues(db, env);
  if (target) {
    const result =
      target === "dnb_covers"
        ? await testDnbCovers(resolved)
        : await testSource(target, resolved);
    return { isbn: testIsbn, results: [result] };
  }
  const order = resolved.order ?? catalogueIds;
  const results = await Promise.all([
    ...order.map((id) => testSource(id, resolved)),
    testDnbCovers(resolved),
  ]);
  return { isbn: testIsbn, results };
}
