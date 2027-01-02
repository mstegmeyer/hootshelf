import { type DetailKey, standingOffers } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { ApiError, api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { type BookDetail, bookQuery, type Candidate } from "./queries";

/** To the row's value, from a button that goes away with its press. */
export function toValue(from: Element | null) {
  const row = from?.closest("[data-row]");
  (
    row?.querySelector<HTMLElement>("[data-add] button") ??
    row?.querySelector<HTMLElement>("dd button")
  )?.focus();
}

/** How a book differs from what the catalogues say, one value at a time. */
export function useCompare(book: BookDetail) {
  const queryClient = useQueryClient();
  const [kept, setKept] = useState<readonly DetailKey[]>([]);
  const ask = useMutation({
    // Offline it fails with its reason instead of waiting.
    networkMode: "always",
    onMutate: () => setKept([]),
    mutationFn: async () => {
      const asked = book.isbns.join();
      const answer = await unwrap(
        api.books[":id"].compare.$post({ param: { id: book.id } }),
      );
      // What changed elsewhere would hide its offer.
      await queryClient.refetchQueries({
        queryKey: bookQuery(book.id).queryKey,
      });
      return { asked, answer };
    },
  });
  const offers = ask.data && standingOffers(book, ask.data, kept);

  return {
    ask,
    offer: (key: DetailKey) => offers?.[key],
    keep: (key: DetailKey) => setKept((keys) => [...keys, key]),
    sources: ask.data?.answer.sources ?? [],
    /** Null while there is nothing to say, as for an answer about other ISBNs. */
    result: offers
      ? {
          differs: Object.keys(ask.data?.answer.theirs ?? {}).length > 0,
          differences: Object.keys(offers).length,
        }
      : null,
  };
}

type Compare = ReturnType<typeof useCompare>;

/** The button at the list's end, and what came of it. */
export function CompareButton({
  compare: { ask, result },
}: {
  compare: Compare;
}) {
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const failed = (error: Error) => {
    const code = error instanceof ApiError ? error.code : null;
    if (code === "metadata_not_found") return t("update.notFound");
    if (code === "metadata_unavailable") return t("lookup.unavailable");
    return errorMessage(error);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        variant="secondary"
        size="small"
        pending={ask.isPending}
        onClick={() => ask.mutate()}
      >
        <RefreshCw aria-hidden size={15} />
        {t("detail.compare.action")}
      </Button>
      <span role="status" className="text-ink-muted text-sm">
        {result &&
          (result.differences > 0
            ? t("detail.compare.differences", { count: result.differences })
            : t(
                result.differs ? "detail.compare.none" : "detail.compare.same",
              ))}
      </span>
      <FormError>{ask.error && failed(ask.error)}</FormError>
    </div>
  );
}

/** "Open Library has 884", with what to do about it. */
export function CompareOffer({
  label,
  compare: { sources },
  value,
  still,
  onTake,
  onKeep,
}: {
  label: string;
  compare: Compare;
  /** As the row would show it. */
  value: string;
  /** Nothing may be done: the buttons only keep their room. */
  still: boolean;
  onTake: () => void;
  onKeep: () => void;
}) {
  const { t } = useTranslation("books");
  // A newer server may know catalogues that have no name here.
  const names = [
    ...new Set(
      sources.map((source) =>
        t([
          `sources.${source as Candidate["sources"][number]}`,
          "sources.other",
        ]),
      ),
    ),
  ];

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset takes no flex layout in WebKit
    <div
      role="group"
      aria-label={label}
      className="mt-1 flex flex-wrap items-center gap-2 text-ink-muted"
    >
      <span className="min-w-0 flex-[1_1_100%] break-words md:flex-[1_1_8rem]">
        {names.length === 1
          ? t("detail.compare.has", { source: names[0], value })
          : t("detail.compare.haveMany", { value })}
      </span>
      <Button
        variant="secondary"
        size="small"
        className={still ? "invisible" : undefined}
        onClick={(event) => {
          toValue(event.currentTarget);
          onTake();
        }}
      >
        {t("detail.compare.take")}
      </Button>
      <Button
        variant="ghost"
        size="small"
        className={still ? "invisible" : undefined}
        onClick={(event) => {
          toValue(event.currentTarget);
          onKeep();
        }}
      >
        {t("detail.compare.keep")}
      </Button>
    </div>
  );
}
