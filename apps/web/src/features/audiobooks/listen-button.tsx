import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Pause, Play } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { bookQuery } from "../books/queries";
import { usePlayer } from "./player";
import { isAudioFileMissing, positionQuery } from "./queries";
import type { PlayerBook } from "./tracking";

/** Plays the audiobook. */
export function ListenButton({
  book,
  fileId,
  variant,
  size,
  className,
}: {
  book: PlayerBook;
  fileId: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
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
  const errorMessage = useErrorMessage();
  const [pending, setPending] = useState(false);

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

  const start = async () => {
    setPending(true);
    try {
      if (await isMissing()) notifyMissing();
      else await player.open(book, fileId);
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      toast({ message: errorMessage(failure) });
    } finally {
      setPending(false);
    }
  };

  const open = player.playing?.fileId === fileId && !player.failed;
  const playingNow = open && player.isPlaying;

  return (
    <Button
      variant={variant}
      size={size}
      pending={pending}
      onClick={open ? player.toggle : () => void start()}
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
  );
}
