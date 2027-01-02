/**
 * The Book page of `id` in the tab that the pathname `from` is in, so that
 * a way from one book to another stays in that tab's stack.
 */
export function bookHref(from: string, id: string) {
  if (from.startsWith("/library")) {
    return { pathname: "/library/books/[id]", params: { id } } as const;
  }
  if (from.startsWith("/people")) {
    return { pathname: "/people/books/[id]", params: { id } } as const;
  }
  if (from.startsWith("/journal")) {
    return { pathname: "/journal/books/[id]", params: { id } } as const;
  }
  if (from.startsWith("/find")) {
    return { pathname: "/find/books/[id]", params: { id } } as const;
  }
  return { pathname: "/books/[id]", params: { id } } as const;
}
