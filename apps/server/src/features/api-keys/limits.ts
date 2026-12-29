import { ApiError } from "../../api/errors.ts";
import type { KeyAccess } from "./service.ts";

export const apiRoot = "/api/v1";

/** Closed to every key, to read too: accounts, and the secret of a public page. */
const closedAreas = ["/account", "/reading/wishlist-link"];

const ownProgressEntry = /^\/reading\/books\/[^/]+\/progress\/[^/]+$/;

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
  return !(method === "POST" && route === "/books/remove");
}

export const keyNotAllowed = (message = "This API key may not do this") =>
  new ApiError(403, "key_not_allowed", message);
