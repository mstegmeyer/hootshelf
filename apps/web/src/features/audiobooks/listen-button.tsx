import { todayIso } from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { myReadingQuery, refreshReading } from "../reading/queries";
import { ListenQuestion, type Question } from "./listen-question";
import { type PlayerBook, usePlayer } from "./player";
import { positionQuery } from "./queries";
import { lookingKey, lookingState, stillLooking } from "./tracking";

const questionFor = {
  read: "again",
  abandoned: "pickUp",
} as const;

/** Plays the audiobook, asking first whether this counts as reading the book. */
export function ListenButton({
  book,
  fileId,
  className,
}: {
  book: PlayerBook;
  fileId: string;
  className?: string;
}) {
  const { t } = useTranslation("audiobooks");
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const player = usePlayer();
  const { data: position } = useQuery(positionQuery(fileId));
  const [question, setQuestion] = useState<Question | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const seen = useRef<{ id: string; status: string } | null>(null);

  const run = async (task: () => Promise<void>) => {
    setPending(true);
    setError(undefined);
    try {
      await task();
    } catch (caught) {
      setError(caught instanceof Error ? caught : new Error(String(caught)));
    } finally {
      setPending(false);
    }
  };

  const start = () =>
    run(async () => {
      const { current } = await queryClient.fetchQuery({
        ...myReadingQuery(book.id),
        staleTime: 0,
      });
      const status = current?.status;
      seen.current = current
        ? { id: current.id, status: current.status }
        : null;
      const looking = stillLooking(
        localStorage.getItem(lookingKey(book.id)),
        seen.current,
      );
      if (
        player.playing?.fileId === fileId ||
        status === "reading" ||
        looking
      ) {
        await player.open(book, fileId);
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
            param: { bookId: book.id },
            json: { status: "reading", date: todayIso() },
          }),
        );
        await refreshReading(queryClient);
      } else {
        localStorage.setItem(lookingKey(book.id), lookingState(seen.current));
      }
      await player.open(book, fileId, {
        fromStart: choice === "start" && question === "again",
      });
      setQuestion(null);
    });

  return (
    <>
      <Button
        disabled={pending}
        onClick={start}
        className={cn("gap-2", className)}
      >
        <Play aria-hidden size={16} />
        {position ? t("continue") : t("listen")}
      </Button>
      <ListenQuestion
        question={question}
        error={error ? errorMessage(error) : undefined}
        pending={pending}
        onAnswer={answer}
        onCancel={() => setQuestion(null)}
      />
    </>
  );
}
