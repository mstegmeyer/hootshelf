import { todayIso } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { refreshReading } from "./queries";
import {
  lookingKey,
  lookingState,
  type Question,
  questionFor,
  type ReadThrough,
} from "./tracking";

export type Answer = "start" | "looking";

type Texts = Record<
  Question,
  { title: string; text: string; action: string }
> & { looking: string };

/** Asks whether opening a book counts as reading it, and keeps the answer. */
export function useTrackingQuestion(bookId: string) {
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [asked, setAsked] = useState<Question | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const seen = useRef<ReadThrough | null>(null);

  const run = async (task: () => Promise<void>, inQuestion = false) => {
    setPending(true);
    setError(undefined);
    try {
      await task();
    } catch (caught) {
      const failure =
        caught instanceof Error ? caught : new Error(String(caught));
      setError(failure);
      // An answer shows its error in the question; starting has none open.
      if (!inQuestion) toast({ message: errorMessage(failure) });
    } finally {
      setPending(false);
    }
  };

  /** Asks unless the book is being read or only looked at; whether it asks. */
  const ask = useCallback(
    (current: ReadThrough | null) => {
      seen.current = current;
      const next = questionFor(
        current,
        localStorage.getItem(lookingKey(bookId)),
      );
      setAsked(next);
      return next !== null;
    },
    [bookId],
  );

  /** Whether the book then opens at its beginning. */
  const keepAnswer = async (answer: Answer) => {
    if (answer === "looking") {
      localStorage.setItem(lookingKey(bookId), lookingState(seen.current));
      return false;
    }
    await unwrap(
      api.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status: "reading", date: todayIso() },
      }),
    );
    await refreshReading(queryClient);
    return asked === "again";
  };

  return {
    asked,
    pending,
    error: error ? errorMessage(error) : undefined,
    run,
    ask,
    keepAnswer,
    close: () => setAsked(null),
  };
}

export type TrackingQuestionProps = {
  question: Pick<
    ReturnType<typeof useTrackingQuestion>,
    "asked" | "pending" | "error" | "close"
  >;
  onAnswer: (answer: Answer) => void;
};

/** Asked before a book opens that is not being read. */
export function TrackingQuestion({
  question: { asked, pending, error, close },
  texts,
  onAnswer,
}: TrackingQuestionProps & { texts: Texts }) {
  return (
    <Dialog open={asked !== null} onOpenChange={(open) => !open && close()}>
      {asked && (
        <DialogContent title={texts[asked].title}>
          <p className="text-sm">{texts[asked].text}</p>
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button disabled={pending} onClick={() => onAnswer("start")}>
              {texts[asked].action}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => onAnswer("looking")}
            >
              {texts.looking}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
