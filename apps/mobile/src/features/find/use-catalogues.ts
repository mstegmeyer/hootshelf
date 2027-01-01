import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { catalogueAsk } from "../../data/find.ts";
import { lookupIsbn, searchCatalogues } from "../books/add-book-flow.ts";
import { errorCode } from "../server/call.ts";
import { useServerReachable } from "../sync/refresh.ts";

/**
 * What the catalogues have for `q`. Answers are kept per question, so one to
 * an older text never shows.
 */
export function useCatalogues(q: string) {
  const reachable = useServerReachable();
  const ask = catalogueAsk(q);
  const question = ask && `${ask.kind}:${ask.value}`;
  const restMs = ask?.restMs;
  const [rested, setRested] = useState<string | null>(null);
  useEffect(() => {
    if (question === null) return;
    const timer = setTimeout(() => setRested(question), restMs);
    return () => clearTimeout(timer);
  }, [question, restMs]);
  const due = reachable && ask !== null && rested === question;

  const query = useQuery({
    queryKey: ["catalogues", question],
    queryFn: async () => {
      if (ask?.kind !== "isbn") return searchCatalogues(ask?.value ?? "");
      try {
        return [await lookupIsbn(ask.value)];
      } catch (error) {
        // No catalogue knows it: an answer, not a failure.
        if (errorCode(error as Error) === "metadata_not_found") return [];
        throw error;
      }
    },
    enabled: due,
    retry: false,
  });

  const looking = due && query.isFetching;
  return {
    looking,
    error: due && !looking ? query.error : null,
    candidates: due && !looking ? query.data : undefined,
    /** Nothing more is to come for these words. */
    settled:
      !reachable || ask === null || (due && !looking && !query.isPending),
    retry: () => void query.refetch(),
  };
}
