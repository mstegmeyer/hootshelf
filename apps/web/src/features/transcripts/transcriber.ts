import { ApiError } from "../../lib/api";
import type { TranscriptState } from "./queries";
import type { FromWorker, Piece, ToWorker } from "./worker-messages";

const retryMs = 30_000;
/** The speed of the first moments says nothing about the rest. */
const speedAfterMs = 20_000;
/** Longer than any computer needs for one step: it was asleep. */
const asleepMs = 300_000;
/**
 * The waits before a run starts again, until a new piece is heard. A browser
 * that took the graphics chip away does not give it back at once: Safari needs
 * a moment, Chrome can refuse for two minutes.
 */
const restartMs = [5000, 30_000, 150_000];

export type Book = {
  fileId: string;
  title: string;
  language: string;
  /** The speech model's name. */
  model: string;
  /** The `createdAt` of the transcript that the new one takes the place of. */
  replaces?: number;
};
export type Ending =
  | "finished"
  | "stopped"
  | "movedOn"
  | "replaced"
  | "demoFull"
  | "noModel"
  | "unreadable"
  | "broken";
export type TranscriberState = {
  current:
    | (Book & {
        phase: "model" | "hearing";
        /** Bytes of the model. */
        loaded: number;
        toLoad: number;
        position: number;
        total: number;
        secondsLeft: number | null;
        offline: boolean;
        /** Nothing more is heard; the run ends once what is kept is stored. */
        closing: boolean;
      })
    | null;
  waiting: Book[];
  /** How the last run of a book ended, until it is started again. */
  ended: Record<string, Ending>;
};
export type TranscriberCalls = {
  state(fileId: string): Promise<TranscriptState>;
  tracks(fileId: string): Promise<{ url: string; duration: number }[]>;
  append(
    fileId: string,
    body: { createdAt: number; model: string; replaces?: number } & Piece,
  ): Promise<TranscriptState>;
};

type SpeechWorker = Pick<
  Worker,
  "postMessage" | "terminate" | "onmessage" | "onerror"
>;

type Run = {
  book: Book;
  worker?: SpeechWorker;
  /** The audiobook's, `undefined` until its state and tracks are read. */
  createdAt?: number;
  /** Heard and not yet stored, in order. */
  pieces: Piece[];
  /** How the run ends once every piece is stored. */
  ending?: Ending;
  busy: boolean;
  retry?: ReturnType<typeof setTimeout>;
  /** Whether a worker is to be started once nothing is kept any more. */
  isDue: boolean;
  restart?: ReturnType<typeof setTimeout>;
  /** Since the last piece. */
  restarts: number;
  /** The first piece may have been stored although its answer was lost. */
  unsure: boolean;
  /** Where the speed is measured from, and when the last progress came. */
  hearing?: { at: number; position: number; last: number };
};

// An answer without one of the server's codes comes from a proxy in front of
// it. Which status that has while the server restarts is up to the proxy.
const isAway = (error: unknown) =>
  !(error instanceof ApiError) ||
  (error.code === "internal" && error.status !== 500);

const isMovedOn = (error: unknown) =>
  error instanceof ApiError && error.code === "transcript_moved_on";

function endingOf(error: unknown): Ending {
  if (!(error instanceof ApiError)) return "broken";
  if (error.status === 507) return "demoFull";
  if (isMovedOn(error)) return "movedOn";
  if (error.code === "audiobook_replaced") return "replaced";
  return "broken";
}

function isStored(
  state: TranscriptState,
  run: Run,
  piece: Piece,
  total: number,
) {
  const { transcript } = state;
  if (!transcript || state.createdAt !== run.createdAt) return false;
  if (transcript.createdAt === run.book.replaces) return false;
  return transcript.until === null
    ? transcript.inBrowser && piece.to === total
    : transcript.until === piece.to;
}

/** Transcribes one book after the other in a worker and stores what it hears. */
export function createTranscriber({
  calls,
  startWorker,
  whenAwake,
  now,
  remember,
  onEnd,
}: {
  calls: TranscriberCalls;
  startWorker: () => SpeechWorker;
  /** Resolves once the browser lets the page work. */
  whenAwake: () => Promise<void>;
  now: () => number;
  /** Keeps the books that a page which is loaded again goes on with. */
  remember: (books: Book[]) => void;
  onEnd: (book: Book, ending: Ending) => void;
}) {
  let state: TranscriberState = { current: null, waiting: [], ended: {} };
  let run: Run | null = null;
  /**
   * Resumed books are not remembered before a new piece is stored. Else a page
   * that transcribing brings down would load and break down forever.
   */
  let awaitsPiece = false;
  const listeners = new Set<() => void>();

  function set(changes: Partial<TranscriberState>) {
    state = { ...state, ...changes };
    remember(unfinished());
    for (const listener of listeners) listener();
  }

  function unfinished() {
    if (!run || awaitsPiece) return [];
    const isGivenUp = run.ending && run.ending !== "finished";
    return isGivenUp ? state.waiting : [run.book, ...state.waiting];
  }

  function show(changes: Partial<NonNullable<TranscriberState["current"]>>) {
    if (state.current) set({ current: { ...state.current, ...changes } });
  }

  function open(book: Book) {
    const opened: Run = {
      book,
      pieces: [],
      busy: false,
      isDue: true,
      restarts: 0,
      unsure: false,
    };
    run = opened;
    set({
      current: {
        ...book,
        phase: "model",
        loaded: 0,
        toLoad: 0,
        position: 0,
        total: 0,
        secondsLeft: null,
        offline: false,
        closing: false,
      },
    });
    void work(opened);
  }

  function add(book: Book) {
    const isThis = (other: Book) => other.fileId === book.fileId;
    if (run?.book.fileId === book.fileId || state.waiting.some(isThis)) return;
    const { [book.fileId]: _, ...ended } = state.ended;
    set({ ended });
    if (run) set({ waiting: [...state.waiting, book] });
    else open(book);
  }

  function release(of: Run) {
    of.worker?.terminate();
    of.worker = undefined;
  }

  /** No more is heard; what was heard is still stored. */
  function close(of: Run, ending: Ending) {
    release(of);
    of.ending ??= ending;
    if (of.pieces.length === 0) return end(of.ending);
    show({ closing: true });
    void work(of);
  }

  /** Goes on after the last piece: a browser can take the graphics chip away. */
  function breakOff(of: Run) {
    const delay = restartMs[of.restarts++];
    if (delay === undefined) return close(of, "broken");
    release(of);
    of.hearing = undefined;
    show({ phase: "model", loaded: 0, toLoad: 0, secondsLeft: null });
    of.restart = setTimeout(async () => {
      await whenAwake();
      if (run !== of) return;
      of.isDue = true;
      void work(of);
    }, delay);
  }

  function drop() {
    if (!run) return;
    clearTimeout(run.retry);
    clearTimeout(run.restart);
    release(run);
    run = null;
  }

  function end(ending: Ending) {
    if (!run) return;
    const { book } = run;
    drop();
    const [next, ...waiting] = state.waiting;
    set({
      current: null,
      waiting,
      ended: { ...state.ended, [book.fileId]: ending },
    });
    if (next) open(next);
    onEnd(book, ending);
  }

  /** The one place that talks to the server, so that never two requests run. */
  async function work(of: Run) {
    if (of.busy || of.retry !== undefined) return;
    of.busy = true;
    try {
      while (run === of) {
        const [piece] = of.pieces;
        if (piece) await send(of, piece);
        else if (of.isDue && !of.ending) await begin(of);
        else break;
      }
    } catch (error) {
      if (run !== of) return;
      if (!isAway(error)) return end(endingOf(error));
      of.unsure = true;
      of.retry = setTimeout(retry, retryMs);
      show({ offline: true });
    } finally {
      of.busy = false;
    }
    if (run === of && of.retry === undefined && of.ending) end(of.ending);
  }

  function retry() {
    if (run?.retry === undefined) return;
    clearTimeout(run.retry);
    run.retry = undefined;
    void work(run);
  }

  async function begin(of: Run) {
    const { fileId, language, model, replaces } = of.book;
    const { createdAt, transcript: found } = await calls.state(fileId);
    if (run !== of) return;
    const transcript = found?.createdAt === replaces ? null : found;
    if (transcript && (transcript.until === null || transcript.model !== model))
      return end("movedOn");
    const tracks = await calls.tracks(fileId);
    if (run !== of) return;

    const from = transcript?.until ?? 0;
    const total = tracks.reduce((sum, track) => sum + track.duration, 0);
    of.unsure = false;
    show({ position: from, total, offline: false });

    const worker = startWorker();
    of.worker = worker;
    const isLive = () => run === of && of.worker === worker;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (isLive()) receive(of, data);
    };
    worker.onerror = () => {
      if (isLive()) breakOff(of);
    };
    worker.postMessage({
      model,
      language,
      from,
      tracks,
    } satisfies ToWorker);
    of.createdAt = createdAt;
    of.isDue = false;
  }

  async function send(of: Run, piece: Piece) {
    const { fileId, model, replaces } = of.book;
    const total = state.current?.total ?? 0;
    const isThere = async () =>
      isStored(await calls.state(fileId), of, piece, total);
    const stored = of.unsure && (await isThere());
    if (run !== of) return;
    if (!stored) {
      try {
        await calls.append(fileId, {
          createdAt: of.createdAt as number,
          model,
          replaces,
          ...piece,
        });
      } catch (error) {
        // The first try may have been stored between the two requests.
        if (!of.unsure || !isMovedOn(error) || !(await isThere())) throw error;
      }
    }
    if (run !== of) return;
    of.pieces.shift();
    of.unsure = false;
    awaitsPiece = false;
    show({ offline: false });
  }

  function receive(of: Run, message: FromWorker) {
    switch (message.type) {
      case "loading":
        show({ loaded: message.loaded, toLoad: message.total });
        break;
      case "away":
        show({ offline: true });
        break;
      case "progress":
        showProgress(of, message.position);
        break;
      case "piece":
        of.pieces.push(message.piece);
        of.restarts = 0;
        void work(of);
        break;
      case "finished":
        close(of, "finished");
        break;
      case "failed":
        console.warn(`Transcribing failed: ${message.message}`);
        if (message.reason === "broken") breakOff(of);
        else close(of, message.reason);
    }
  }

  function showProgress(of: Run, position: number) {
    if (!of.hearing || now() - of.hearing.last > asleepMs) {
      of.hearing = { at: now(), position, last: now() };
    }
    of.hearing.last = now();
    const elapsed = now() - of.hearing.at;
    const heard = position - of.hearing.position;
    const total = state.current?.total ?? 0;
    show({
      phase: "hearing",
      position,
      offline: of.retry !== undefined,
      secondsLeft:
        elapsed >= speedAfterMs && heard > 0
          ? Math.round(((total - position) * elapsed) / heard / 1000)
          : null,
    });
  }

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(book: Book) {
      awaitsPiece = false;
      add(book);
    },
    /** Goes on with the books remembered before the page was loaded again. */
    resume(books: Book[]) {
      awaitsPiece = true;
      for (const book of books) add(book);
    },
    stop(fileId: string) {
      if (run?.book.fileId !== fileId) {
        set({
          waiting: state.waiting.filter((book) => book.fileId !== fileId),
        });
        return;
      }
      close(run, "stopped");
    },
    /** Tries to send what is kept; called when the connection is back. */
    sendNow: retry,
    dispose() {
      drop();
      set({ current: null, waiting: [] });
    },
  };
}
