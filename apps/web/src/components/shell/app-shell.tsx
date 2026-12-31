import { useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  useMatch,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PlayerProvider, usePlayer } from "../../features/audiobooks/player";
import { PlayerBar } from "../../features/audiobooks/player-bar";
import { AddBookDialog } from "../../features/books/add-book-dialog";
import { FormatQuestionProvider } from "../../features/reading/format-question";
import { ReviewProvider } from "../../features/reading/review";
import { useStartOffer } from "../../features/reading/start-bar";
import { TranscriberLine } from "../../features/transcripts/transcriber-line";
import { TranscriberProvider } from "../../features/transcripts/transcriber-provider";
import { cn } from "../../lib/cn";
import { createHeldDeletions, HeldContext } from "../../lib/held";
import { rememberPressed } from "../../lib/pressed";
import { ToastProvider, ToastViewport } from "../ui/toast";
import { keyPressOf, searchFieldId, shortcutFor } from "./shortcuts";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";

export function AppShell() {
  return (
    <PlayerProvider>
      <ToastProvider>
        <HeldProvider>
          <TranscriberProvider>
            <ReviewProvider>
              <FormatQuestionProvider>
                <Shell />
              </FormatQuestionProvider>
            </ReviewProvider>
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

/** One click listener for every signed-in page, for the windows that open. */
function useRememberPressed() {
  useEffect(() => {
    const onClick = ({ target, detail }: MouseEvent) => {
      const focused = document.activeElement;
      // Made with a key: Enter in a field, for one, clicks the form's button.
      const isByKey = detail === 0 && focused && focused !== document.body;
      const element = isByKey ? focused : target;
      if (element instanceof Element) rememberPressed(element);
    };
    // Capturing, to come before the handler that opens the window.
    document.addEventListener("click", onClick, { capture: true });
    return () =>
      document.removeEventListener("click", onClick, { capture: true });
  }, []);
}

/** One keydown listener for every signed-in page. */
function useShortcuts(enabled: boolean) {
  const player = usePlayer();
  const navigate = useNavigate();
  const latest = useRef({ player, navigate, enabled });
  latest.current = { player, navigate, enabled };

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    const focusSearch = (triesLeft: number) => {
      const field = document.getElementById(searchFieldId);
      if (field) field.focus();
      else if (triesLeft > 0) {
        retry = setTimeout(() => focusSearch(triesLeft - 1), 100);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const { player, navigate, enabled } = latest.current;
      if (!enabled) return;
      const shortcut = shortcutFor(keyPressOf(event), {
        playerOpen: player.playing !== null,
      });
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut === "toggle") player.toggle();
      else if (shortcut === "back") player.skipBack();
      else if (shortcut === "forward") player.skipForward();
      else {
        clearTimeout(retry);
        if (!document.getElementById(searchFieldId)) {
          void navigate({ to: "/library" });
        }
        focusSearch(20);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      clearTimeout(retry);
    };
  }, []);
}

function Shell() {
  const { t } = useTranslation();
  const { playing } = usePlayer();
  // The player bar is higher while it offers to start the book.
  const startOffered = useStartOffer(playing?.bookId).shown;
  const isReader = Boolean(
    useMatch({ from: "/_app/read/$fileId", shouldThrow: false }),
  );
  useShortcuts(!isReader);
  useRememberPressed();
  const search = useSearch({ from: "/_app" });
  const navigate = useNavigate();

  if (isReader) {
    return (
      <>
        <Outlet />
        <ToastViewport className="bottom-0" />
      </>
    );
  }

  return (
    <div className="min-h-dvh md:flex">
      <a
        href="#main"
        className="sr-only no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-medium focus:text-sm focus:shadow-lg"
      >
        {t("nav.skipToContent")}
      </a>
      {/* Where the page scrolls under the status bar, keep it readable. */}
      <div
        aria-hidden
        className="fixed inset-x-0 top-0 z-10 h-[env(safe-area-inset-top)] bg-ground"
      />
      <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 border-border border-r bg-sidebar md:block">
        <Sidebar />
      </aside>
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "min-w-0 flex-1 px-4 pt-[max(env(safe-area-inset-top),16px)] outline-none md:px-10 md:pt-8",
          !playing
            ? "pb-28 md:pb-12"
            : startOffered
              ? "pb-72 md:pb-56"
              : "pb-44 md:pb-28",
          "md:in-[body:has([data-read-along])]:mb-read-along",
        )}
      >
        <TranscriberLine />
        <Outlet />
      </main>
      <div className="md:hidden">
        <TabBar />
      </div>
      <PlayerBar />
      {/* Above the tab bar on phones and above the player bar while it shows.
          On phones a dialog is a sheet at the bottom with its buttons there, so
          while one is open the toast goes to the top instead of covering them. */}
      <ToastViewport
        className={cn(
          "md:left-[232px]",
          !playing
            ? "bottom-[calc(51px+max(env(safe-area-inset-bottom),8px))] md:bottom-0"
            : startOffered
              ? "bottom-[calc(223px+max(env(safe-area-inset-bottom),8px))] md:bottom-[182px]"
              : "bottom-[calc(113px+max(env(safe-area-inset-bottom),8px))] md:bottom-[72px]",
          "md:in-[body:has([data-read-along])]:mb-read-along",
          // Above it in the longest language, or "Undo" would cover "Remove".
          "in-[body:has([data-selection-bar])]:mb-36",
          "max-md:in-[body:has([role=dialog])]:top-[env(safe-area-inset-top)] max-md:in-[body:has([role=dialog])]:bottom-auto max-md:in-[body:has([role=dialog])]:items-start",
        )}
      />
      <AddBookDialog
        open={search.add === true}
        own={search.own}
        start={search.start}
        isbn={search.isbn}
        title={search.title}
        lookupIsbn={search.lookupIsbn}
        onOpenChange={(open) =>
          void navigate({
            to: ".",
            search: (prev) => ({
              ...prev,
              add: open || undefined,
              own: undefined,
              start: undefined,
              isbn: undefined,
              title: undefined,
              lookupIsbn: undefined,
            }),
            replace: true,
            resetScroll: false,
          })
        }
      />
    </div>
  );
}
