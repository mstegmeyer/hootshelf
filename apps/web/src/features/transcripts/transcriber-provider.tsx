import { useQueryClient } from "@tanstack/react-query";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { pressedControl } from "../../lib/pressed";
import { activities } from "../activity/activities";
import { useSendRemoval } from "./queries";
import { type Book, createTranscriber, type Ending } from "./transcriber";
import { transcriberCalls } from "./transcriber-calls";
import { TranscriptDialog } from "./transcript-dialog";
import {
  sleepsWhenHidden,
  TranscriberContext,
  useEndingReason,
} from "./use-transcriber";

/** Keeps the tab open and the computer awake while `isBusy`. */
function useStayingAwake(isBusy: boolean) {
  useEffect(() => {
    if (!isBusy) return;
    let lock: WakeLockSentinel | undefined;
    let isOver = false;
    // The browser lets go of the lock while the tab is hidden.
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock?.request("screen").then(
        (held) => {
          if (isOver) void held.release();
          else lock = held;
        },
        () => {},
      );
    };
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    hold();
    document.addEventListener("visibilitychange", hold);
    window.addEventListener("beforeunload", ask);
    return () => {
      isOver = true;
      void lock?.release();
      document.removeEventListener("visibilitychange", hold);
      window.removeEventListener("beforeunload", ask);
    };
  }, [isBusy]);
}

const whenAwake = () =>
  new Promise<void>((resolve) => {
    const check = () => {
      if (sleepsWhenHidden && document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", check);
      resolve();
    };
    document.addEventListener("visibilitychange", check);
    check();
  });

const rememberedKey = "transcripts.unfinished";

const activityId = ({ fileId }: Book) => `transcript-${fileId}`;

/** Holds the app's one transcriber, so that it goes on whatever page is open. */
export function TranscriberProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const endingReason = useEndingReason();
  const [opened, setOpened] = useState<Book>();
  const opener = useRef<Element | null>(null);
  const activityOf = (book: Book) => ({
    id: activityId(book),
    kind: "transcript" as const,
    title: book.title,
    share: null,
    waiting: 0,
    open: () => {
      opener.current = pressedControl();
      setOpened(book);
    },
  });
  const onEnd = useRef((_book: Book, _ending: Ending) => {});
  onEnd.current = (book, ending) => {
    if (ending === "stopped") return activities.remove(activityId(book));
    activities.set({
      ...activityOf(book),
      state: ending === "finished" ? "done" : "failed",
      reason: endingReason(ending),
    });
  };
  const [remembered] = useState<Book[]>(() =>
    JSON.parse(sessionStorage.getItem(rememberedKey) ?? "[]"),
  );
  const [transcriber] = useState(() =>
    createTranscriber({
      calls: transcriberCalls(queryClient),
      startWorker: () =>
        new Worker(new URL("./transcriber.worker.ts", import.meta.url), {
          type: "module",
        }),
      whenAwake,
      now: () => Date.now(),
      // The tab's own storage, so that another tab does not start them too.
      remember: (books) =>
        sessionStorage.setItem(rememberedKey, JSON.stringify(books)),
      onEnd: (book, ending) => onEnd.current(book, ending),
    }),
  );
  const state = useSyncExternalStore(transcriber.subscribe, transcriber.get);

  const onChange = useRef(() => {});
  onChange.current = () => {
    const { current, waiting } = transcriber.get();
    if (!current) return;
    const { position, total } = current;
    activities.set({
      ...activityOf(current),
      share: total > 0 ? position / total : null,
      waiting: waiting.length,
      state: "running",
    });
  };

  useEffect(() => {
    // Not from `state`, which is drawn later than `onEnd` is called.
    const unsubscribe = transcriber.subscribe(() => onChange.current());
    transcriber.resume(remembered);
    window.addEventListener("online", transcriber.sendNow);
    return () => {
      unsubscribe();
      window.removeEventListener("online", transcriber.sendNow);
      transcriber.dispose();
    };
  }, [transcriber, remembered]);

  useStayingAwake(state.current !== null);

  const sendRemoval = useSendRemoval();

  const start = async (book: Book) => {
    // So that the browser does not throw the model away when space is short.
    void navigator.storage?.persist();
    await sendRemoval(book.fileId);
    // It may have to wait now, and how it ended before no longer counts.
    activities.remove(activityId(book));
    transcriber.start(book);
  };

  return (
    <TranscriberContext.Provider
      value={{ state, start, stop: transcriber.stop }}
    >
      {children}
      {opened && (
        <TranscriptDialog
          book={opened}
          // What opened it goes when it said how a transcript ended.
          closeFocus={() =>
            opener.current instanceof HTMLElement && opener.current.isConnected
              ? opener.current
              : document.getElementById("main")
          }
          onClose={() => setOpened(undefined)}
        />
      )}
    </TranscriberContext.Provider>
  );
}
