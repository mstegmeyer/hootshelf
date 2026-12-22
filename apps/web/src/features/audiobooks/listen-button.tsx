import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Pause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { sessionQuery } from "../../lib/session";
import { bookQuery } from "../books/queries";
import { myReadingQuery } from "../reading/queries";
import { type Answer, useTrackingQuestion } from "../reading/tracking-question";
import { ListenQuestion } from "./listen-question";
import { usePlayer } from "./player";
import { isAudioFileMissing, positionQuery } from "./queries";
import type { PlayerBook } from "./tracking";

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
  const queryClient = useQueryClient();
  const player = usePlayer();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: session } = useQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  const { data: position } = useQuery(positionQuery(fileId));
  const question = useTrackingQuestion(book.id);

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

  const start = () =>
    question.run(async () => {
      if (await isMissing()) {
        notifyMissing();
        return;
      }
      const { current } = await queryClient.fetchQuery({
        ...myReadingQuery(book.id),
        staleTime: 0,
      });
      if (player.playing?.fileId === fileId || !question.ask(current)) {
        await player.open(book, fileId);
      }
    });

  const answer = (choice: Answer) =>
    question.run(async () => {
      if (await isMissing()) {
        question.close();
        notifyMissing();
        return;
      }
      const fromStart = await question.keepAnswer(choice);
      await player.open(book, fileId, { fromStart });
      question.close();
    }, true);

  const open = player.playing?.fileId === fileId && !player.failed;
  const playingNow = open && player.isPlaying;

  return (
    <>
      <Button
        disabled={question.pending}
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
      <ListenQuestion question={question} onAnswer={answer} />
    </>
  );
}
