import { useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  useMatch,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { activities } from "../../features/activity/activities";
import { ActivityAnnouncer } from "../../features/activity/activity-pill";
import { PlayerProvider, usePlayer } from "../../features/audiobooks/player";
import { PlayerBar } from "../../features/audiobooks/player-bar";
import { AddBookDialog } from "../../features/books/add-book-dialog";
import { FindProvider } from "../../features/find/find-dialog";
import { useFind } from "../../features/find/use-find";
import { FinishProvider } from "../../features/finish/finish-provider";
import { dropImports } from "../../features/imports/run-store";
import { findOptionsOf } from "../../features/library/search";
import { TranscriberProvider } from "../../features/transcripts/transcriber-provider";
import { UploadEffects } from "../../features/uploads/upload-effects";
import { dropUploads } from "../../features/uploads/upload-runs";
import { createHeldDeletions, HeldContext } from "../../lib/held";
import { useFrame } from "../../lib/room";
import { ToastProvider, ToastViewport } from "../ui/toast";
import { BottomBar } from "./bottom-bar";
import { useDock } from "./dock";
import { InShellContext } from "./error-states";
import { Rail } from "./rail";
import { isMac, keyPressOf, shortcutFor } from "./shortcuts";

export function AppShell() {
  useEffect(
    () => () => {
      // What runs or has ended is not for the next person who signs in.
      dropImports();
      dropUploads();
      for (const { id } of activities.get()) activities.remove(id);
    },
    [],
  );
  return (
    <PlayerProvider>
      <ToastProvider>
        <HeldProvider>
          <ActivityAnnouncer />
          <TranscriberProvider>
            <FinishProvider>
              <FindProvider>
                <UploadEffects />
                <Shell />
              </FindProvider>
            </FinishProvider>
          </TranscriberProvider>
        </HeldProvider>
      </ToastProvider>
    </PlayerProvider>
  );
}

/** Keeps the deletions that wait while the pages inside change. */
function HeldProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [announced, setAnnounced] = useState<{ id: number; text: string }>();
  const [deletions] = useState(() => ({
    ...createHeldDeletions(queryClient),
    announce: (text: string) =>
      setAnnounced((last) => ({ id: (last?.id ?? 0) + 1, text })),
  }));
  useEffect(() => {
    const leave = () => void deletions.flush({ leaving: true });
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      // Not later, when somebody else may have signed in.
      leave();
    };
  }, [deletions]);
  useEffect(() => {
    if (!announced) return;
    // Read by then, and not to be found at the end of the page later.
    const timer = setTimeout(setAnnounced, 1000, undefined);
    return () => clearTimeout(timer);
  }, [announced]);
  return (
    <HeldContext value={deletions}>
      {children}
      {/* Always there: one that comes together with its text is often not read. */}
      <p aria-live="polite" className="sr-only">
        {/* A new element each time, or the same text again would be silent. */}
        <span key={announced?.id}>{announced?.text}</span>
      </p>
    </HeldContext>
  );
}

/** One keydown listener for every signed-in page. */
function useShortcuts(isReader: boolean) {
  const player = usePlayer();
  const find = useFind();
  const latest = useRef({ player, find, isReader });
  latest.current = { player, find, isReader };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { player, find, isReader } = latest.current;
      const shortcut = shortcutFor(keyPressOf(event), {
        playerOpen: player.playing !== null,
        mac: isMac(),
      });
      // The reader's keys are its own.
      if (!shortcut || (isReader && !(event.metaKey || event.ctrlKey))) return;
      event.preventDefault();
      if (shortcut === "toggle") player.toggle();
      else if (shortcut === "back") player.skipBack();
      else if (shortcut === "forward") player.skipForward();
      else find.open();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

const noAdding = {
  add: undefined,
  own: undefined,
  start: undefined,
  isbn: undefined,
  title: undefined,
  lookupIsbn: undefined,
  byHand: undefined,
};

function Shell() {
  const { t } = useTranslation();
  const isReader = Boolean(
    useMatch({ from: "/_app/read/$fileId", shouldThrow: false }),
  );
  useShortcuts(isReader);
  useFrame(!isReader);
  const search = useSearch({ from: "/_app" });
  const navigate = useNavigate();
  const dock = useDock("dock");
  const toast = useDock("toast");

  // An address that says what to add opens "Find or add", once.
  const find = useFind();
  const asked = useRef<object>(null);
  useEffect(() => {
    const options = findOptionsOf(search);
    if (!options || asked.current === search) return;
    asked.current = search;
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, ...noAdding }),
      hash: true,
      replace: true,
      resetScroll: false,
    }).then(() => find.open(options));
  }, [search, navigate, find]);

  const addBook = (
    <AddBookDialog
      open={search.add === true && !findOptionsOf(search)}
      own={search.own}
      start={search.start}
      isbn={search.isbn}
      title={search.title}
      lookupIsbn={search.lookupIsbn}
      byHand={search.byHand}
      onOpenChange={(open) =>
        void navigate({
          to: ".",
          search: (prev) => ({
            ...prev,
            ...noAdding,
            add: open || undefined,
          }),
          replace: true,
          resetScroll: false,
        })
      }
    />
  );

  if (isReader) {
    return (
      <>
        <Outlet />
        <ToastViewport />
        {addBook}
      </>
    );
  }

  return (
    <>
      <a
        href="#main"
        className="sr-only no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-round focus:bg-surface focus:px-4 focus:py-2 focus:font-medium focus:text-sm focus:shadow-float focus:-outline-offset-4"
      >
        {t("nav.skipToContent")}
      </a>
      {/* Where the page scrolls under the status bar, keep it readable. */}
      <div
        aria-hidden
        className="fixed inset-x-0 top-0 z-10 h-[env(safe-area-inset-top)] bg-surface md:hidden"
      />
      <Rail />
      {/* The window scrolls, not the sheet: only the edges stand still over it.
          A scroll bar that takes room goes while a menu or dialog is open, and
          `width-before-scroll-bar` is how Radix' scroll lock leaves its room to
          what does not stand in the page. */}
      <div
        aria-hidden
        className="width-before-scroll-bar pointer-events-none fixed top-(--sheet-top) right-(--sheet-right) bottom-(--sheet-bottom) left-(--sheet-left) z-10 hidden rounded-sheet outline-[100px] outline-room md:block forced-colors:hidden print:hidden"
      />
      <main
        id="main"
        tabIndex={-1}
        className="mr-(--sheet-right) ml-(--sheet-left) min-h-dvh bg-surface px-4 pt-[max(env(safe-area-inset-top),16px)] pb-[calc(var(--page-end)+24px)] outline-none md:pt-[calc(var(--sheet-top)+32px)] lg:px-10"
      >
        <InShellContext value={true}>
          <Outlet />
        </InShellContext>
      </main>
      <div
        ref={dock}
        className="width-before-scroll-bar fixed inset-x-2.5 bottom-[max(10px,env(safe-area-inset-bottom))] z-20 flex max-h-[calc(100dvh-20px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col gap-2.5 md:right-[calc(var(--sheet-right)+10px)] md:left-[calc(var(--sheet-left)+10px)] print:hidden"
      >
        <PlayerBar />
        <BottomBar />
      </div>
      {/* On phones a dialog is a sheet at the bottom with its buttons there, so
          while one is open the toast goes to the top instead of covering them. */}
      <ToastViewport
        ref={toast}
        // Over the large player, unless a window stands over that one, it
        // stands at the bottom, where room is left.
        className="in-[body:has([data-player-full]):not(:has([role=dialog]:not([data-player-full])))]:top-auto! in-[body:has([data-player-full]):not(:has([role=dialog]:not([data-player-full])))]:bottom-3! in-[body:has([data-player-full]):not(:has([role=dialog]:not([data-player-full])))]:items-end! md:right-(--sheet-right) md:left-(--sheet-left) max-md:in-[body:has([role=dialog])]:top-[calc(env(safe-area-inset-top)+16px)] max-md:in-[body:has([role=dialog])]:bottom-auto max-md:in-[body:has([role=dialog])]:items-start"
      />
      {addBook}
    </>
  );
}
