import { toneOf } from "@hootshelf/core";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown, X } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import { type CSSProperties, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { leaves } from "../../components/ui/leaves";
import { Segmented } from "../../components/ui/segmented";
import { fly } from "../../lib/fly";
import { roomColor } from "../../lib/room";
import { useWide } from "../../lib/use-desktop";
import { BookCover } from "../books/book-cover";
import {
  TranscriptView,
  useLineSearchAsked,
} from "../transcripts/transcript-view";
import { ChapterList } from "./chapter-list";
import { usePlayer } from "./player";
import { ListeningStartBar } from "./player-bar";
import { BookmarkControls, type PlayerMarks } from "./player-marks";
import { BackToPlace, Progress, Transport, useNow } from "./player-progress";
import { SleepButton } from "./sleep-button";
import { SpeedButton } from "./speed-button";

const barCover = () => document.querySelector("[data-player-cover]");

/** Where the bar stands, as what is cut off the window to leave only that. */
function barBox() {
  const box = document
    .querySelector("[data-player-bar]")
    ?.getBoundingClientRect();
  if (!box) return "inset(100% 0 0 0 round 24px)";
  return `inset(${box.top}px ${innerWidth - box.right}px ${innerHeight - box.bottom}px ${box.left}px round 24px)`;
}

/**
 * Brings the cover over from the bar, and returns how to take it back, from
 * where it is by then.
 */
function travels(player: HTMLElement) {
  const cover = () =>
    player.querySelector<HTMLElement>("[data-player-full-cover]");
  const bar = barCover();
  const there = cover();
  const coming = bar && there ? fly(bar, there) : undefined;
  // One cover to see: the large one waits for its picture to arrive.
  const show = () => there?.style.removeProperty("visibility");
  if (coming && there) {
    there.style.visibility = "hidden";
    void Promise.allSettled(
      coming.getAnimations().map(({ finished }) => finished),
    ).then(show);
  }
  return () => {
    const from = coming?.isConnected ? coming : cover();
    const back = barCover();
    if (from && back && fly(from, back)) {
      // What shrinks away shows no second one.
      const stays = cover();
      if (stays) stays.style.visibility = "hidden";
    }
    coming?.remove();
  };
}

/** The playing book over the whole window, in the colour of its cover. */
export function PlayerFull({
  open,
  onClose,
  marks,
}: {
  open: boolean;
  onClose: () => void;
  marks: PlayerMarks;
}) {
  const now = useNow();
  const content = useRef<HTMLDivElement>(null);
  const attach = useCallback((element: HTMLDivElement | null) => {
    content.current = element;
    if (!element) return;
    element.style.setProperty("--from-box", barBox());
    const takeBack = travels(element);
    const leave = leaves(element);
    return () => {
      takeBack();
      // Closed while it still grows, it turns round from here.
      element.style.clipPath = getComputedStyle(element).clipPath;
      leave?.();
    };
  }, []);
  if (!open || !now) return null;
  return (
    <Primitive.Root open onOpenChange={(next) => !next && onClose()}>
      <Primitive.Portal>
        {/* Seen by nobody: Radix holds the page still only under one. */}
        <Primitive.Overlay className="fixed inset-0 z-50" />
        <Primitive.Content
          ref={attach}
          aria-describedby={undefined}
          data-player-full
          onEscapeKeyDown={(event) => {
            // A field that takes Escape for itself.
            const { target } = event;
            if (
              target instanceof HTMLElement &&
              target.hasAttribute("data-keeps-escape")
            )
              event.preventDefault();
          }}
          // On the dialog itself, so that Space plays and pauses.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            // Without a bar the player itself was closed: on to the page.
            const back =
              barCover()?.closest("button") ?? document.getElementById("main");
            event.preventDefault();
            back?.focus({ preventScroll: true });
          }}
          onInteractOutside={(event) => event.preventDefault()}
          className="player-full on-room fixed inset-0 z-50 flex animate-player-in flex-col bg-room text-ink outline-none data-leaving:animate-player-out"
          style={
            { "--room": roomColor(toneOf(now.book.coverUrl)) } as CSSProperties
          }
        >
          <Primitive.Title className="sr-only">
            {now.book.title}
          </Primitive.Title>
          <Body onClose={onClose} marks={marks} />
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

/** The cover and what is done while listening. */
function Side({ marks, onClose }: { marks: PlayerMarks; onClose: () => void }) {
  const { t } = useTranslation("audiobooks");
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const now = useNow();
  if (!now) return null;
  const { book } = now;
  return (
    <div className="my-auto flex w-full max-w-[480px] flex-col items-center gap-3 text-center [@media(max-height:500px)]:gap-1">
      <div
        data-player-full-cover
        // On a phone held sideways there is room for the controls only.
        className="aspect-[2/3] w-[min(280px,24dvh)] shrink-0 lg:w-[min(420px,32dvh)] [@media(max-height:500px)]:hidden"
      >
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          imageUrl={book.coverUrl}
          size="page"
          className="size-full md:size-full"
        />
      </div>
      <div className="flex max-w-full flex-col">
        <h2 className="break-words font-[560] font-serif text-[1.75rem] leading-tight [@media(max-height:500px)]:text-xl">
          <Link
            to="/books/$bookId"
            params={{ bookId: book.id }}
            // In place of the player's entry, which would lead nowhere.
            replace
            title={t("player.openBook")}
            onClick={(event) => {
              if (pathname !== `/books/${book.id}`) return;
              event.preventDefault();
              onClose();
            }}
            className="text-ink no-underline hover:text-ink hover:underline"
          >
            {book.title}
          </Link>
        </h2>
        {book.authors.length > 0 && (
          <p className="text-ink-muted text-sm">{book.authors.join(", ")}</p>
        )}
        <p className="font-semibold text-sm">{now.name}</p>
      </div>
      <Progress marks={marks} className="w-full" />
      <BackToPlace />
      <div className="flex items-center gap-5">
        <Transport />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <SpeedButton tone="room" />
        <SleepButton tone="room" />
        <ChapterList marks={marks} />
        <BookmarkControls marks={marks} />
      </div>
      <ListeningStartBar className="[@media(max-height:500px)]:gap-1 [@media(max-height:500px)]:p-1.5" />
    </div>
  );
}

function Body({ onClose, marks }: { onClose: () => void; marks: PlayerMarks }) {
  const { t } = useTranslation(["audiobooks", "transcripts"]);
  const { playing, close } = usePlayer();
  const now = useNow();
  const isWide = useWide();
  const [view, setView] = useState<"player" | "transcript">("player");
  const isAsked = useLineSearchAsked(playing?.fileId);
  if (isAsked && view !== "transcript") setView("transcript");
  if (!now || !playing) return null;
  const { book } = now;
  const showsPlayer = isWide || view === "player";

  return (
    <>
      {/* With large text the switch takes a line of its own. */}
      <div className="@container flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 pt-[max(env(safe-area-inset-top),12px)] md:px-6">
        <Button
          variant="glass"
          aria-label={t("player.backToPage")}
          title={t("player.backToPage")}
          onClick={onClose}
          className="size-11 shrink-0 rounded-full px-0"
        >
          <ChevronDown aria-hidden size={22} />
        </Button>
        <div className="flex min-w-0 flex-1 justify-center @max-[22rem]:order-last @max-[22rem]:basis-full">
          {!isWide && (
            <Segmented
              kind="switch"
              label={t("player.views")}
              items={[
                { value: "player", label: t("player.view") },
                {
                  value: "transcript",
                  label: t("transcripts:readAlong.action"),
                },
              ]}
              value={view}
              onChange={setView}
              itemClassName="px-4"
            />
          )}
        </div>
        <Button
          variant="glass"
          aria-label={t("player.close")}
          title={t("player.close")}
          onClick={() => void close()}
          className="size-11 shrink-0 rounded-full px-0"
        >
          <X aria-hidden size={20} />
        </Button>
      </div>
      {/* The room below is for a message, which stands over nothing here. In a
          short window the controls may use it, and it is scrolled to. */}
      <div className="flex min-h-0 flex-1 gap-8 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+76px)] lg:px-10 [@media(max-height:500px)]:pb-[env(safe-area-inset-bottom)]">
        {showsPlayer && (
          <div className="flex min-w-0 flex-1 flex-col items-center overflow-y-auto [@media(max-height:500px)]:pb-19">
            <Side marks={marks} onClose={onClose} />
          </div>
        )}
        {(isWide || view === "transcript") && (
          <div className="mx-auto flex min-h-0 w-full min-w-0 max-w-[720px] flex-1 flex-col [@media(max-height:500px)]:pb-19">
            <div className="flex min-h-0 flex-1 flex-col">
              <TranscriptView fileId={playing.fileId} book={book} />
            </div>
            {!isWide && (
              <div className="flex shrink-0 flex-col items-center gap-1 pt-2">
                <div className="w-full">
                  <Progress marks={marks} />
                </div>
                <BackToPlace />
                <div className="flex items-center gap-4">
                  <Transport />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
