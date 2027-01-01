import { X } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BookCover } from "../books/book-cover";
import { StartBar } from "../reading/start-bar";
import {
  useDropLineSearch,
  useLineSearchAsked,
} from "../transcripts/transcript-view";
import { useFullPlayer, useLeaveFullPlayer } from "./full-player";
import { usePlayer } from "./player";
import { PlayerFull } from "./player-full";
import { usePlayerMarks } from "./player-marks";
import { iconButton, Progress, Transport, useNow } from "./player-progress";
import { SleepButton } from "./sleep-button";
import { SpeedButton } from "./speed-button";

export function ListeningStartBar({ className }: { className?: string }) {
  const { t } = useTranslation("audiobooks");
  const { book } = usePlayer();
  if (!book) return null;
  return (
    <StartBar
      bookId={book.id}
      question={t("player.askListening")}
      confirmLabel={t("player.yesTrack")}
      dismissLabel={t("player.justLooking")}
      className={className}
    />
  );
}

function OpenBar({ fileId }: { fileId: string }) {
  const { t } = useTranslation("audiobooks");
  const { close } = usePlayer();
  const marks = usePlayerMarks();
  const now = useNow();
  const full = useFullPlayer();
  const isAsked = useLineSearchAsked(fileId);

  // A search that was asked for is answered in the large player.
  useEffect(() => {
    if (isAsked) full.open();
  }, [isAsked, full.open]);

  if (!now) return null;
  const { book } = now;
  return (
    <>
      <ListeningStartBar className="my-2 w-[calc(100%-1.5rem)]" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 md:gap-x-4 md:px-6 md:py-3">
        <button
          type="button"
          aria-label={`${t("player.expand")}: ${book.title}`}
          title={t("player.expand")}
          onClick={full.open}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl text-left touch:min-h-11 md:min-w-40 xl:w-56 xl:flex-none"
        >
          <span data-player-cover className="shrink-0">
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              imageUrl={book.coverUrl}
              size="spine"
            />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-semibold text-sm">{book.title}</span>
            <span className="truncate text-ink-muted text-xs">{now.name}</span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          <Transport skipClassName="max-md:hidden" />
        </div>
        <Progress
          marks={marks}
          className="basis-full xl:order-none xl:flex-1 xl:basis-0 md:order-first"
        />
        <div className="flex shrink-0 items-center gap-1 max-md:hidden">
          <SpeedButton />
          <SleepButton />
          <button
            type="button"
            aria-label={t("player.close")}
            onClick={() => void close()}
            className={iconButton}
          >
            <X aria-hidden size={20} />
          </button>
        </div>
      </div>
      <PlayerFull open={full.isOpen} onClose={full.close} marks={marks} />
    </>
  );
}

/** The bar at the bottom of every signed-in page while an audiobook is open. */
export function PlayerBar() {
  const { t } = useTranslation("audiobooks");
  const { playing } = usePlayer();
  useDropLineSearch(playing?.fileId);
  useLeaveFullPlayer(playing !== null);
  if (!playing) return null;
  return (
    <section
      data-player-bar
      aria-label={t("player.region")}
      // In a low window it scrolls, and the menu below it stays whole.
      className="min-h-0 overflow-y-auto rounded-3xl bg-surface shadow-float md:mb-2.5 forced-colors:border"
    >
      <OpenBar key={playing.fileId} fileId={playing.fileId} />
    </section>
  );
}
