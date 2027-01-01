import { actionTimes, placeWanted } from "@hootshelf/core";
import {
  type InfiniteData,
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { MoveHorizontal } from "lucide-react";
import { type Ref, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import type { Beside } from "../../lib/drag";
import { queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import type { ReadingItem, wantQuery } from "./queries";

const placing = ["want-place"];

export type Pages = InfiniteData<
  { items: ReadingItem[]; nextCursor: string | null; total: number },
  string | undefined
>;

/** The list with the book beside its new neighbour, in pages as long as before. */
function withPlace(data: Pages, bookId: string, beside: Beside): Pages {
  const items = data.pages.flatMap((page) => page.items);
  const rows = items.map(({ id, book }, at) => ({
    id,
    bookId: book.id,
    order: -at,
  }));
  const placed = new Map(
    placeWanted(rows, bookId, beside)?.map(({ id, order }) => [id, order]),
  );
  const order = new Map(rows.map((row) => [row.id, row.order]));
  const orderOf = ({ id }: ReadingItem) => placed.get(id) ?? order.get(id) ?? 0;
  const sorted = items.toSorted((a, b) => orderOf(b) - orderOf(a));
  let from = 0;
  return {
    ...data,
    pages: data.pages.map((page) => {
      const slice = sorted.slice(from, from + page.items.length);
      from += page.items.length;
      return { ...page, items: slice };
    }),
  };
}

/**
 * The order one gives the books one wants to read, on one of the two lists that
 * follow it: moved at once, saved one move after the other, and taken back with
 * "Undo".
 */
export function useWantOrder({
  query,
  list,
  items,
  shown,
  total,
}: {
  query: ReturnType<typeof wantQuery>;
  list: {
    hasNextPage: boolean;
    fetchNextPage(): Promise<{
      hasNextPage: boolean;
      isError: boolean;
      error: Error | null;
    }>;
  };
  items: ReadingItem[];
  /** What the page shows of the loaded pages. */
  shown(data: Pages | undefined): ReadingItem[];
  total: number;
}) {
  const { t } = useTranslation(["journal", "common"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [said, setSaid] = useState("");
  const key: QueryKey = query.queryKey;
  const read = () => queryClient.getQueryData<Pages>(key);

  // The order the server was last seen to have, while moves are on their way.
  const saved = useRef<Pages>(undefined);
  const place = useMutation({
    mutationKey: placing,
    // One after the other: each move builds on the one before.
    scope: { id: "want-place" },
    networkMode: "always",
    mutationFn: ({ bookId, beside }: { bookId: string; beside: Beside }) =>
      unwrap(
        api.reading.books[":bookId"]["want-place"].$put({
          param: { bookId },
          json: beside,
        }),
      ),
    onMutate: async ({ bookId, beside }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = read();
      if (queryClient.isMutating({ mutationKey: placing }) === 1) {
        saved.current = before;
      }
      if (before) {
        queryClient.setQueryData(key, withPlace(before, bookId, beside));
      }
    },
    onSuccess: (_, { bookId, beside }) => {
      saved.current &&= withPlace(saved.current, bookId, beside);
    },
    onError: (error) => {
      queryClient.setQueryData(key, saved.current);
      toast({
        message:
          error instanceof ApiError && error.code === "not_wanted"
            ? t("want.notWanted")
            : errorMessage(error),
        tone: "error",
      });
    },
    onSettled: () => {
      // An answer in between would put the later moves back.
      if (queryClient.isMutating({ mutationKey: placing }) > 1) return;
      // The wishlist as others see it has the same order.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.reading.wishlistBooks(),
      });
      return queryClient.invalidateQueries({ queryKey: key });
    },
  });

  // Moving a card takes the focus from its button.
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const refocus = useRef<() => HTMLElement | null | undefined>(undefined);
  const order = items.map((item) => item.id).join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the order changed
  useLayoutEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = undefined;
    // Only when it is nowhere: one may have gone on since.
    if (document.activeElement === document.body) target()?.focus();
  }, [order]);

  const move = (bookId: string, beside: Beside, fromMenu = false) => {
    const before = shown(read());
    const at = before.findIndex(({ book }) => book.id === bookId);
    const moved = before[at];
    const previous = before[at - 1];
    const next = before[at + 1];
    const back: Beside | undefined = previous
      ? { after: previous.book.id }
      : next && { before: next.book.id };
    const others = before.filter((item) => item !== moved);
    const neighbour = "before" in beside ? beside.before : beside.after;
    const to =
      others.findIndex(({ book }) => book.id === neighbour) +
      ("before" in beside ? 0 : 1);
    if (!moved || !back || to === at) return;
    if (fromMenu) refocus.current = () => buttons.current.get(bookId);
    place.mutate({ bookId, beside });
    setSaid(t("want.place", { title: moved.book.title, at: to + 1, total }));
    toast({
      message: t("want.moved"),
      undo: {
        ms: actionTimes.undo,
        onClick: () => place.mutate({ bookId, beside: back }),
      },
    });
  };

  const toEnd = async (bookId: string) => {
    let result = list.hasNextPage ? await list.fetchNextPage() : undefined;
    while (result?.hasNextPage && !result.isError) {
      result = await list.fetchNextPage();
    }
    if (result?.error) {
      toast({ message: errorMessage(result.error), tone: "error" });
      return;
    }
    const last = shown(read()).at(-1);
    if (last && last.book.id !== bookId) {
      move(bookId, { after: last.book.id }, true);
    }
  };

  const menuButton = (bookId: string) => (button: HTMLButtonElement | null) => {
    if (button) buttons.current.set(bookId, button);
  };

  return { move, toEnd, said, menuButton, refocus };
}

/** The moves of one book, for whoever does not drag. */
export function MoveMenu({
  title,
  triggerRef,
  first,
  previous,
  next,
  hasMore,
  onMove,
  onToEnd,
  className,
}: {
  title: string;
  triggerRef: Ref<HTMLButtonElement>;
  /** The books around it, by id. */
  first: string | undefined;
  previous: string | undefined;
  next: string | undefined;
  /** Whether books after the last one shown are still to come. */
  hasMore: boolean;
  onMove(beside: Beside): void;
  onToEnd(): void;
  className?: string;
}) {
  const { t } = useTranslation("journal");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={triggerRef}
        aria-label={t("want.move", { title })}
        className={cn(
          "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-surface text-ink touch:size-11",
          className,
        )}
      >
        <MoveHorizontal aria-hidden size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          disabled={!previous}
          onSelect={() => first && onMove({ before: first })}
        >
          {t("want.toFront")}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!previous}
          onSelect={() => previous && onMove({ before: previous })}
        >
          {t("want.forward")}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!next}
          onSelect={() => next && onMove({ after: next })}
        >
          {t("want.back")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!next && !hasMore} onSelect={onToEnd}>
          {t("want.toEnd")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
