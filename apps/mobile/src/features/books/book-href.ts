/**
 * The Book page of `id` in the tab that the pathname `from` is in, so that
 * a way from one book to another stays in that tab's stack.
 */
export function bookHref(from: string, id: string) {
  if (from.startsWith("/reading")) {
    return { pathname: "/reading/books/[id]", params: { id } } as const;
  }
  if (from.startsWith("/more/household")) {
    return { pathname: "/more/household/books/[id]", params: { id } } as const;
  }
  if (from.startsWith("/loans")) {
    return { pathname: "/loans/books/[id]", params: { id } } as const;
  }
  if (from.startsWith("/statistics")) {
    return { pathname: "/statistics/books/[id]", params: { id } } as const;
  }
  return { pathname: "/books/[id]", params: { id } } as const;
}
