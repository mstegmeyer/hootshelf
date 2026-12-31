import {
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Check } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "../books/book-cover";
import type { ChangeMark, MarkAction } from "./queries";

const textButton =
  "inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent text-sm no-underline hover:text-accent-hover aria-disabled:cursor-default aria-disabled:opacity-60";

/** One book of a wishlist, with what the reader of the list can do with it. */
export function WishCard({
  book,
  title,
  isbn,
  mark,
  change,
  listKey,
}: {
  book: {
    id: string;
    title: string;
    authors: string[];
    imageUrl: string | null;
  };
  /** The title as shown, where it links somewhere. */
  title?: ReactNode;
  isbn: string | null;
  /** Left out for one's own list, which says nothing about marks. */
  mark?: "taken" | "mine" | null;
  change: ChangeMark;
  /** The query that shows the list. */
  listKey: QueryKey;
}) {
  const { t } = useTranslation("wishlist");
  const { t: tReading } = useTranslation("reading");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [asking, setAsking] = useState(false);
  const [raced, setRaced] = useState(false);
  const [announced, setAnnounced] = useState("");
  const keep = useRef<HTMLButtonElement>(null);
  const warning = useId();
  const mutation = useMutation({
    mutationFn: change,
    // Offline it has to fail and say so, not wait for the connection.
    networkMode: "always",
    onMutate: () => {
      setRaced(false);
      setAnnounced("");
    },
    onSuccess: (_, action: MarkAction) => {
      if (action === "take") setAnnounced(t("mark.marked"));
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "already_taken") {
        setRaced(true);
        return;
      }
      toast({
        message:
          error instanceof ApiError && error.status === 429
            ? t("page.tooMany")
            : error instanceof ApiError
              ? errorMessage(error)
              : t("mark.notSaved"),
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: listKey }),
  });
  const run = (action: MarkAction) => {
    if (!mutation.isPending) mutation.mutate(action);
  };
  // Somebody else's gift needs no second buyer.
  const buy = isbn && mark !== "taken" && mark !== undefined;

  return (
    <li className="flex min-w-0 gap-3.5 rounded-xl border border-border bg-surface p-3.5 md:p-4">
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        imageUrl={book.imageUrl}
        size="small"
      />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
        <h3 className="font-semibold font-serif text-[17px] leading-[22px] [overflow-wrap:anywhere]">
          {title ?? book.title}
        </h3>
        <p className="text-ink-muted text-sm leading-5 [overflow-wrap:anywhere]">
          {book.authors.join(", ")}
        </p>
        {mark === null && (
          <Button
            aria-label={t("mark.takeNamed", { title: book.title })}
            pending={mutation.isPending}
            onClick={() => run("take")}
            className="mt-1 h-11"
          >
            {t("mark.take")}
          </Button>
        )}
        {mark === "taken" && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4">
            <span className="rounded-full bg-lent-tint px-3 py-1 font-semibold text-[13px] text-lent leading-[18px]">
              {t("mark.taken")}
            </span>
            <button
              type="button"
              aria-label={t("mark.freeNamed", { title: book.title })}
              aria-disabled={mutation.isPending}
              onClick={() => {
                if (!mutation.isPending) setAsking(true);
              }}
              className={textButton}
            >
              {t("mark.free")}
            </button>
          </div>
        )}
        {mark === "mine" && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4">
            <span className="flex items-center gap-1.5 rounded-full bg-accent-tint px-3 py-1 font-semibold text-[13px] text-accent-hover leading-[18px]">
              <Check aria-hidden size={14} />
              {t("mark.mine")}
            </span>
            <button
              type="button"
              aria-label={t("mark.undoNamed", { title: book.title })}
              aria-disabled={mutation.isPending}
              onClick={() => run("undo")}
              className={textButton}
            >
              {t("mark.undo")}
            </button>
          </div>
        )}
        {raced && (
          <p role="alert" className="text-danger text-sm leading-5">
            {t("mark.raced")}
          </p>
        )}
        {buy && (
          <a
            aria-label={t("mark.buyNamed", { title: book.title })}
            href={tReading("buy.url", { isbn })}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className={textButton}
          >
            {tReading("buy.link")}
          </a>
        )}
        <p role="status" className="sr-only">
          {announced}
        </p>
      </div>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent
          title={t("freeConfirm.title")}
          layout="sheet"
          describedBy={warning}
          initialFocus={keep}
        >
          <p id={warning} className="text-ink-nav text-sm leading-5">
            {t("freeConfirm.text", { title: book.title })}
          </p>
          <DialogFooter>
            <Button
              variant="dangerSolid"
              onClick={() => {
                setAsking(false);
                run("free");
              }}
            >
              {t("mark.free")}
            </Button>
            <DialogClose asChild>
              <Button ref={keep} variant="secondary">
                {t("freeConfirm.keep")}
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
