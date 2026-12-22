import { todayIso } from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { bookQuery } from "../books/queries";
import { myReadingQuery, refreshReading } from "../reading/queries";
import { lookingKey, lookingState, stillLooking } from "../reading/tracking";
import { ListenQuestion, type Question } from "./listen-question";
import { type PlayerBook, usePlayer } from "./player";
import { isAudioFileMissing, positionQuery } from "./queries";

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
  const toast = useToast();
  const navigate = useNavigate();
  const { data: session } = useQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  const { data: position } = useQuery(positionQuery(fileId));
  const [question, setQuestion] = useState<Question | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();
  const seen = useRef<{ id: string; status: string } | null>(null);

  const notifyMissing = () => {
    toast({
      message: t(isAdmin ? "player.missingAdmin" : "player.missing"),
      actions: isAdmin
        ? [
            {
              label: t("player.open"),
              onClick: () =>
                void navigate({
                  to: "/books/$bookId",
                  params: { bookId: book.id },
                }),
            },
          ]
        : undefined,
    });
  };

  const isMissing = async () => {
    const detail = await queryClient.fetchQuery(bookQuery(book.id));
    return isAudioFileMissing(detail.files, fileId);
  };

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

  const start = () =>
    run(async () => {
      if (await isMissing()) {
        notifyMissing();
        return;
      }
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
      if (await isMissing()) {
        setQuestion(null);
        notifyMissing();
        return;
      }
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
    }, true);

  const open = player.playing?.fileId === fileId && !player.failed;
  const playingNow = open && player.isPlaying;

  return (
    <>
      <Button
        disabled={pending}
        onClick={open ? player.toggle : start}
        className={cn("gap-2", className)}
      >
        {playingNow ? (
          <Pause aria-hidden size={16} />
        ) : (
          <Play aria-hidden size={16} />
        )}
        {playingNow
          ? t("player.pause")
          : open || position
            ? t("continue")
            : t("listen")}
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
