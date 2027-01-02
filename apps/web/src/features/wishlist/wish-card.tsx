import {
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Check } from "lucide-react";
import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button, PlainButton } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "../books/book-cover";
import type { ChangeMark, MarkAction } from "./queries";

/** The look of the buy link, also where it only stands for one. */
export const buyLink =
  "inline-flex min-h-11 items-center font-semibold text-accent text-sm";

const textButton = cn(
  buyLink,
  "cursor-pointer no-underline hover:text-accent-hover",
);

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
    colorIndex?: number;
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
  const takeButton = useRef<HTMLButtonElement>(null);
  const freeButton = useRef<HTMLButtonElement>(null);
  const control = () => takeButton.current ?? freeButton.current;
  const hasActed = useRef(false);
  const run = (action: MarkAction) => {
    hasActed.current = true;
    mutation.mutate(action);
  };
  // The answer can swap the button that was pressed for another one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the mark changed
  useLayoutEffect(() => {
    if (!hasActed.current) return;
    hasActed.current = false;
    // Only when it is nowhere: one may have gone on since.
    if (document.activeElement === document.body) control()?.focus();
  }, [mark]);
  // Somebody else's gift needs no second buyer.
  const buy = isbn && mark !== "taken" && mark !== undefined;

  const isMine = mark === "mine";
  const face = (shown: boolean) =>
    cn("col-start-1 row-start-1", !shown && "invisible");
  return (
    <WishFace
      id={book.id}
      title={book.title}
      heading={title}
      authors={book.authors}
      imageUrl={book.imageUrl}
      colorIndex={book.colorIndex}
    >
      {/* One button for both, so that it keeps its place, size and focus. */}
      {(mark === null || isMine) && (
        <Button
          ref={takeButton}
          variant={isMine ? "secondary" : "primary"}
          aria-label={
            isMine
              ? `${t("mark.mine")}. ${t("mark.undoNamed", { title: book.title })}`
              : t("mark.takeNamed", { title: book.title })
          }
          pending={mutation.isPending}
          onClick={() => run(isMine ? "undo" : "take")}
          className="w-full px-2 text-center"
        >
          <span className="grid justify-items-center">
            <span className={face(!isMine)}>{t("mark.take")}</span>
            <span className={face(isMine)}>
              <Check aria-hidden size={14} className="mr-1 inline" />
              {t("mark.mine")}
            </span>
          </span>
        </Button>
      )}
      {mark === "taken" && (
        <div className="flex flex-col items-start">
          <span className="rounded-full bg-lent-tint px-3 py-1 font-semibold text-[13px] text-lent leading-[18px]">
            {t("mark.taken")}
          </span>
          <PlainButton
            ref={freeButton}
            aria-label={t("mark.freeNamed", { title: book.title })}
            pending={mutation.isPending}
            onClick={() => setAsking(true)}
            className={cn(textButton, "text-left")}
          >
            {t("mark.free")}
          </PlainButton>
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
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent
          title={t("freeConfirm.title")}
          layout="sheet"
          describedBy={warning}
          initialFocus={keep}
          closeFocus={control}
        >
          <p id={warning} className="text-ink-nav text-sm leading-5">
            {t("freeConfirm.text", { title: book.title })}
          </p>
          <DialogFooter>
            <Button
              variant="danger"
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
    </WishFace>
  );
}

/** Two beside each other on a phone, otherwise covers of 160 px. */
export const wishGrid =
  "grid grid-cols-2 gap-x-4 gap-y-8 min-[34rem]:grid-cols-[repeat(auto-fill,160px)]";

/** A wish as everybody sees it, with what can be done about it below. */
export function WishFace({
  id,
  title,
  heading,
  authors,
  imageUrl,
  colorIndex,
  children,
}: {
  id: string;
  title: string;
  /** In place of the title, where it links somewhere. */
  heading?: ReactNode;
  authors: string[];
  imageUrl: string | null;
  colorIndex?: number;
  children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-0.5">
      <BookCover
        id={id}
        title={title}
        authors={authors}
        imageUrl={imageUrl}
        colorIndex={colorIndex}
        size="grid"
        className="mb-2 w-full max-w-40"
      />
      <h3 className="font-semibold font-serif text-[17px] leading-[22px] [overflow-wrap:anywhere]">
        {heading ?? title}
      </h3>
      <p className="text-ink-muted text-sm leading-5 [overflow-wrap:anywhere]">
        {authors.join(", ")}
      </p>
      <div className="mt-auto flex w-full max-w-40 flex-col items-start gap-1 pt-1.5">
        {children}
      </div>
    </li>
  );
}
