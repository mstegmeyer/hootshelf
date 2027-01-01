import { catalogueAsk, fold, parseBookQuery } from "@hootshelf/core";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError } from "../../lib/api";
import { useHeld } from "../../lib/held";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import { lookupIsbn, searchCatalogues } from "../books/queries";
import { heldBook } from "../books/removal";
import { useHeldBooks } from "../books/use-held-books";
import { contactsQuery } from "../contacts/queries";
import {
  libraryQuery,
  suggestionsQuery,
  summaryQuery,
} from "../library/queries";
import { noFilters } from "../library/search";
import { currentQuery } from "../reading/queries";
import { membersQuery } from "../statistics/queries";
import { useOwnWishes } from "../wishlist/share-dialog";
import type { Command, Person } from "./find-groups";

const typingRestMs = 500;
const peopleShown = 4;

/** What the catalogues have for `q`; an answer to an older text never shows. */
function useCatalogues(q: string) {
  const ask = catalogueAsk(q, typingRestMs);
  const question = ask && `${ask.kind}:${ask.value}`;
  const restMs = ask?.restMs;
  const [rested, setRested] = useState<string | null>(null);
  useEffect(() => {
    if (question === null) return;
    const timer = setTimeout(() => setRested(question), restMs);
    return () => clearTimeout(timer);
  }, [question, restMs]);
  const due = ask !== null && rested === question;
  const query = useQuery({
    queryKey: queryKeys.catalogueLookup(question ?? ""),
    queryFn: async () => {
      if (ask?.kind !== "isbn") return searchCatalogues(ask?.value ?? "");
      try {
        return [await lookupIsbn(ask.value)];
      } catch (error) {
        // No catalogue knows it: an answer, not a failure.
        if (error instanceof ApiError && error.code === "metadata_not_found") {
          return [];
        }
        throw error;
      }
    },
    enabled: due,
    retry: false,
  });
  const isOffline = due && query.fetchStatus === "paused";
  const looking = due && query.fetchStatus === "fetching" && !query.data;
  return {
    looking,
    silent: isOffline || (due && query.isError && !looking),
    candidates: (due && query.data) || [],
    settled: ask === null || isOffline || (due && !query.isPending),
  };
}

/** Everything the field can show for `text`. */
export function useResults(text: string) {
  const q = text.trim();
  const { has } = useHeld();
  const held = (id: string) => has(heldBook(id));
  const goingBooks = useHeldBooks();

  const library = useInfiniteQuery({
    ...libraryQuery({ ...noFilters, q }),
    enabled: q !== "",
    placeholderData: keepPreviousData,
  });
  // Offline, the books of the words before are all there is to stand in.
  const stale = library.isPlaceholderData && library.fetchStatus === "paused";
  const page = q && !stale ? library.data?.pages[0] : undefined;
  const failed =
    q !== "" && !page && (library.isError || library.fetchStatus === "paused");
  const owned = (page?.items ?? []).filter((item) => !held(item.id));
  const total = (page?.total ?? 0) - ((page?.items.length ?? 0) - owned.length);
  /** One's own books for these very words are there, or will not come. */
  const answered =
    !q ||
    library.fetchStatus === "paused" ||
    (!library.isPlaceholderData && !library.isPending);

  const { wishes = [] } = useOwnWishes();
  const words = fold(q);
  const wished = words
    ? wishes.filter(({ book }) =>
        [book.title, ...book.authors].some((s) => fold(s).includes(words)),
      )
    : [];

  const suggestions = useQuery({
    ...suggestionsQuery(q),
    enabled: q !== "" && answered && !failed && total === 0,
  });
  const suggested = (total === 0 && suggestions.data?.items) || [];

  const members = useQuery(membersQuery);
  const contacts = useQuery(contactsQuery);
  const people: Person[] =
    words && parseBookQuery(q)?.kind !== "isbn"
      ? [
          ...(members.data ?? []).map((m) => ({ ...m, member: true })),
          ...(contacts.data ?? []).map((c) => ({ ...c, member: false })),
        ]
          .filter(({ name }) =>
            fold(name)
              .split(/\s+/)
              .some((_, i, parts) =>
                parts.slice(i).join(" ").startsWith(words),
              ),
          )
          .slice(0, peopleShown)
          .map(({ id, name, member }) => ({ id, name, member }))
      : [];

  const current = useQuery(currentQuery);
  const catalogues = useCatalogues(q);

  return {
    q,
    answered,
    owned,
    total,
    wished,
    wishes,
    failed,
    retry: () => void library.refetch(),
    suggested: suggested.filter((item) => !held(item.id)),
    people,
    open: (current.data?.items ?? []).filter(
      (item) => !goingBooks.includes(item.book.id),
    ),
    catalogues,
    held,
  };
}

/** The commands the person may use. */
export function useCommands(labels: Record<string, string>): Command[] {
  const { data: session } = useQuery(sessionQuery);
  const { data: summary } = useQuery(summaryQuery);
  const may: Record<string, boolean> = {
    upload: session?.user.role === "admin",
    folder: session?.user.role === "admin",
    lend: !!summary?.books,
  };
  return Object.entries(labels)
    .filter(([key]) => may[key] ?? true)
    .map(([key, label]) => ({ key, label }));
}
