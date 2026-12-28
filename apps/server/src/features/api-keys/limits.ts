import { ApiError } from "../../api/errors.ts";
import type { KeyAccess } from "./service.ts";

const apiRoot = "/api/v1";

/** Closed to every key, to read too: accounts, and the secret of a public page. */
const closedAreas = ["/account", "/reading/wishlist-link"];

const ownProgressEntry = /^\/reading\/books\/[^/]+\/progress\/[^/]+$/;

/** Changes other than `DELETE` that remove or replace what is stored. */
const destructive = [
  { method: "POST", path: /^\/books\/remove$/ },
  { method: "PUT", path: /^\/files\/[^/]+\/transcript$/ },
  { method: "POST", path: /^\/files\/[^/]+\/transcript\/lines$/ },
];

/**
 * Whether a key may send this request, `path` being the decoded one that the
 * router matches. Routes for admins are refused by `requireAdmin`, and
 * replacing a file by `POST /books/{id}/files`.
 */
export function keyMay(
  access: KeyAccess,
  method: string,
  path: string,
): boolean {
  const route = path.slice(apiRoot.length);
  if (
    closedAreas.some((area) => route === area || route.startsWith(`${area}/`))
  ) {
    return false;
  }
  if (method === "GET" || method === "HEAD") return true;
  if (access !== "write") return false;
  if (method === "DELETE") return ownProgressEntry.test(route);
  return !destructive.some(
    (change) => change.method === method && change.path.test(route),
  );
}

export const keyNotAllowed = () =>
  new ApiError(403, "key_not_allowed", "This API key may not do this");
