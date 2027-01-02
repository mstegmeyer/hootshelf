import { formatPath, ownedFormats, type ReadFormat } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  PlainButton,
  ringOverRowIcon,
} from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { audiobookOf } from "../audiobooks/queries";
import { FormatIcon } from "../books/format-icon";
import type { BookDetail } from "../books/queries";
import { useCopyName } from "../loans/lend-dialog";
import { refreshReading } from "./queries";

type Question = {
  book: BookDetail;
  readingId: string;
  borrowedFrom: string | null;
  /** `format` is null when the question was skipped. */
  onClose: (format: ReadFormat | null) => void;
};

/** The forms the household has of the book, which the question offers. */
export const formatsOf = (book: BookDetail, borrowedFrom: string | null) =>
  ownedFormats({
    copies: book.copies,
    files: book.files,
    borrowed: borrowedFrom !== null,
  });

function FormatChoices({
  question,
  pending,
  onClose,
}: {
  question: Question;
  pending: RefObject<ReadFormat | null>;
  onClose: Question["onClose"];
}) {
  const { t } = useTranslation(["reading", "library"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const copyName = useCopyName();
  const { book, readingId, borrowedFrom } = question;

  const save = useMutation({
    mutationFn: (chosen: ReadFormat) =>
      unwrap(
        api.reading.books[":bookId"].review.$put({
          param: { bookId: book.id },
          json: { format: chosen, readingId },
        }),
      ),
    onMutate: (chosen) => {
      pending.current = chosen;
    },
    onError: () => {
      pending.current = null;
    },
    // Not awaited: the question would stay open until the reloads are done.
    onSettled: () => void refreshReading(queryClient),
  });

  const details: Record<ReadFormat, () => string> = {
    print: () =>
      [
        ...book.copies.map((copy) =>
          [copyName(copy), copy.location && formatPath(copy.location.path)]
            .filter(Boolean)
            .join(", "),
        ),
        borrowedFrom && t("borrowedFrom", { name: borrowedFrom }),
      ]
        .filter(Boolean)
        .join(" · "),
    ebook: () =>
      book.files
        .filter((file) => file.format !== "audio")
        .map((file) => file.format.toUpperCase())
        .join(", "),
    audiobook: () => format.length(audiobookOf(book)?.duration ?? 0),
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {formatsOf(book, borrowedFrom).map((value) => (
          <PlainButton
            key={value}
            pending={save.isPending && save.variables === value}
            blocked={save.isPending}
            onClick={() =>
              save.mutate(value, { onSuccess: () => onClose(value) })
            }
            className={cn(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-border px-3.5 py-2 text-left hover:bg-sidebar",
              ringOverRowIcon,
            )}
          >
            <FormatIcon format={value} size={20} />
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold text-sm leading-5">
                {t(`library:format.${value}`)}
              </span>
              <span className="truncate text-[13px] text-ink-muted leading-[18px]">
                {details[value]()}
              </span>
            </span>
          </PlainButton>
        ))}
      </div>
      <FormError>{save.error ? errorMessage(save.error) : undefined}</FormError>
      <DialogFooter>
        <Button variant="secondary" onClick={() => onClose(null)}>
          {t("format.skip")}
        </Button>
      </DialogFooter>
    </div>
  );
}

const FormatQuestionContext = createContext<
  ((question: Question) => void) | null
>(null);

/**
 * Asks how a finished book was read and saves the answer. Closing the dialog
 * in any other way skips the question.
 */
export function useFormatQuestion() {
  const ask = useContext(FormatQuestionContext);
  if (!ask) throw new Error("useFormatQuestion needs a FormatQuestionProvider");
  return ask;
}

/** Holds the one format question. */
export function FormatQuestionProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation("reading");
  const [question, setQuestion] = useState<Question | null>(null);
  // The answer on its way: closing then is not skipping.
  const pending = useRef<ReadFormat | null>(null);
  const ask = useCallback((next: Question) => {
    pending.current = null;
    setQuestion(next);
  }, []);
  const close = (format: ReadFormat | null) => {
    setQuestion(null);
    question?.onClose(format ?? pending.current);
  };

  return (
    <FormatQuestionContext.Provider value={ask}>
      {children}
      {question && (
        <Dialog open onOpenChange={(open) => !open && close(null)}>
          <DialogContent title={t("format.question")} layout="sheet">
            <FormatChoices
              key={question.readingId}
              question={question}
              pending={pending}
              onClose={close}
            />
          </DialogContent>
        </Dialog>
      )}
    </FormatQuestionContext.Provider>
  );
}
