import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { isPhoneOrTablet } from "./can-transcribe";
import { useSendRemoval } from "./queries";
import {
  type Book,
  createTranscriber,
  type Ending,
  type TranscriberState,
} from "./transcriber";
import { transcriberCalls } from "./transcriber-calls";

const TranscriberContext = createContext<{
  state: TranscriberState;
  /** Over once the removal of the transcript from before was answered. */
  start(book: Book): Promise<void>;
  stop(fileId: string): void;
} | null>(null);

export function useTranscriber() {
  const transcriber = useContext(TranscriberContext);
  if (!transcriber) {
    throw new Error("useTranscriber needs a TranscriberProvider");
  }
  return transcriber;
}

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

/** Safari puts a hidden page to sleep and gives it no graphics chip. */
export const sleepsWhenHidden = navigator.vendor.startsWith("Apple");

export const isPhone = isPhoneOrTablet(navigator);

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

/** Holds the app's one transcriber, so that it goes on whatever page is open. */
export function TranscriberProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useTranslation("transcripts");
  const onEnd = useRef((_book: Book, _ending: Ending) => {});
  onEnd.current = (book, ending) => {
    if (ending === "stopped") return;
    const { title } = book;
    toast({
      message:
        ending === "finished"
          ? t("transcribe.done", { title })
          : t("transcribe.failed", { title }),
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

  useEffect(() => {
    transcriber.resume(remembered);
    window.addEventListener("online", transcriber.sendNow);
    return () => {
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
    transcriber.start(book);
  };

  return (
    <TranscriberContext.Provider
      value={{ state, start, stop: transcriber.stop }}
    >
      {children}
    </TranscriberContext.Provider>
  );
}
