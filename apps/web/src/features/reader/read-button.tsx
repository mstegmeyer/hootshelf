import { todayIso } from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { lookingKey, lookingState, stillLooking } from "../audiobooks/tracking";
import { myReadingQuery, refreshReading } from "../reading/queries";
import { positionQuery } from "./queries";
import { ReadQuestion, type ReadQuestionKind } from "./read-question";

const questionFor = {
  read: "again",
  abandoned: "pickUp",
} as const;

/**
 * Opens the browser EPUB reader, asking first whether this counts as reading
 * the book (with the same "Just looking" memory as `ListenButton`).
 */
export function ReadButton({
  bookId,
  fileId,
  variant = "primary",
  label,
  showIcon = true,
  className,
}: {
  bookId: string;
  fileId: string;
  variant?: "primary" | "secondary";
  /** Explicit button label (e.g. "Continue" on the Reading page); defaults to "Continue" when a position exists, else "Read". */
  label?: string;
  showIcon?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("reader");
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: position } = useQuery(positionQuery(fileId));
  const [question, setQuestion] = useState<ReadQuestionKind | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const seen = useRef<{ id: string; status: string } | null>(null);

  const openReader = (fromStart = false) =>
    navigate({
      to: "/read/$fileId",
      params: { fileId },
      search: fromStart ? { fromStart: true } : {},
    });

  const run = async (task: () => Promise<void>, inQuestion = false) => {
    setPending(true);
    setError(undefined);
    try {
      await task();
    } catch (caught) {
      const failure =
        caught instanceof Error ? caught : new Error(String(caught));
      setError(failure);
      if (!inQuestion) toast({ message: errorMessage(failure) });
    } finally {
      setPending(false);
    }
  };

  const start = () =>
    run(async () => {
      const { current } = await queryClient.fetchQuery({
        ...myReadingQuery(bookId),
        staleTime: 0,
      });
      const status = current?.status;
      seen.current = current
        ? { id: current.id, status: current.status }
        : null;
      const looking = stillLooking(
        localStorage.getItem(lookingKey(bookId)),
        seen.current,
      );
      if (status === "reading" || looking) {
        await openReader();
        return;
      }
      setQuestion(
        status === "read" || status === "abandoned"
          ? questionFor[status]
          : "start",
      );
    });

  const answer = (choice: "start" | "looking") =>
    run(async () => {
      if (choice === "start") {
        await unwrap(
          api.reading.books[":bookId"].$put({
            param: { bookId },
            json: { status: "reading", date: todayIso() },
          }),
        );
        await refreshReading(queryClient);
      } else {
        localStorage.setItem(lookingKey(bookId), lookingState(seen.current));
      }
      const fromStart = choice === "start" && question === "again";
      setQuestion(null);
      await openReader(fromStart);
    }, true);

  const text = label ?? (position ? t("continue") : t("read"));

  return (
    <>
      <Button
        variant={variant}
        disabled={pending}
        onClick={start}
        className={cn("gap-2", className)}
      >
        {showIcon && <BookOpen aria-hidden size={16} />}
        {text}
      </Button>
      <ReadQuestion
        question={question}
        error={error ? errorMessage(error) : undefined}
        pending={pending}
        onAnswer={answer}
        onCancel={() => setQuestion(null)}
      />
    </>
  );
}
