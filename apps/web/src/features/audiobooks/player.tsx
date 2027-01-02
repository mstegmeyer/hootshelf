import { todayIso } from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { myReadingQuery } from "../reading/queries";
import { pruneEntryKeys } from "../reading/tracking";
import { syncPositionState, useMediaSession } from "./media-session";
import { playerCalls } from "./player-calls";
import {
  createPlayer,
  type PlayerController,
  type PlayerState,
} from "./player-controller";
import {
  createPlayerSettings,
  type PlayerSettingsStore,
} from "./player-settings";
import { playerSettingsQuery } from "./queries";

type Player = Pick<
  PlayerState,
  "isPlaying" | "rate" | "failed" | "sleep" | "sleepSpan" | "backTo" | "moves"
> &
  Pick<
    PlayerController,
    | "open"
    | "openAt"
    | "close"
    | "flush"
    | "toggle"
    | "seek"
    | "moveBook"
    | "jumpToMark"
    | "save"
    | "skipBack"
    | "skipForward"
    | "jumpToChapter"
    | "setSleep"
    | "addSleepMinutes"
    | "previewRate"
  > & {
    /** What is open, `null` while there is no bar. */
    playing: { bookId: string; fileId: string } | null;
    book: NonNullable<PlayerState["loaded"]>["book"] | null;
    line: NonNullable<PlayerState["loaded"]>["line"] | null;
  };

type Settings = {
  settings: ReturnType<PlayerSettingsStore["get"]>;
  change: PlayerSettingsStore["change"];
};

const PlayerContext = createContext<Player | null>(null);
const PlayerSettingsContext = createContext<Settings | null>(null);
const PlayerTimeContext = createContext<PlayerController["time"] | null>(null);

export function usePlayer() {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer needs a PlayerProvider");
  return player;
}

/** The person's player settings, and how to change them. */
export function usePlayerSettings() {
  const settings = useContext(PlayerSettingsContext);
  if (!settings) throw new Error("usePlayerSettings needs a PlayerProvider");
  return settings;
}

/** The place on the book's line, in milliseconds; updates without re-rendering other controls. */
export function usePlayerTime() {
  const time = useContext(PlayerTimeContext);
  if (!time) throw new Error("usePlayerTime needs a PlayerProvider");
  return useSyncExternalStore(time.subscribe, time.get, time.get);
}

/** Holds the one audio element of the app and connects its player to React. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [calls] = useState(() => playerCalls(queryClient));
  const [settings] = useState(() =>
    createPlayerSettings({
      storage: localStorage,
      now: () => Date.now(),
      send: (changes) => void calls.saveSettings(changes),
    }),
  );
  const [player] = useState(() =>
    createPlayer({
      calls,
      settings,
      storage: localStorage,
      now: () => Date.now(),
      isOnline: () => navigator.onLine,
      showPosition: (duration, time, rate) =>
        syncPositionState(navigator.mediaSession, duration, time, rate),
    }),
  );
  const state = useSyncExternalStore(player.state.subscribe, player.state.get);
  const { loaded, isPlaying, rate, failed, sleep, backTo, moves } = state;
  const { sleepSpan } = state;

  const values = useSyncExternalStore(settings.subscribe, settings.get);
  const { data: server } = useQuery(playerSettingsQuery);
  useEffect(() => {
    if (server) settings.sync(server);
  }, [server, settings]);
  const settingsValue = useMemo(
    () => ({ settings: values, change: settings.change }),
    [values, settings],
  );

  // Keep the playing book's reading status subscribed so navigating away from
  // /books/$bookId does not let TanStack Query GC it and halt progress logging.
  const loadedBookId = loaded?.book.id;
  useQuery({
    ...myReadingQuery(loadedBookId ?? ""),
    enabled: loadedBookId !== undefined,
  });

  useEffect(() => {
    pruneEntryKeys(localStorage, "playerEntry", todayIso());
  }, []);

  useEffect(() => {
    if (!audioRef.current) return;
    const detach = player.attach(audioRef.current);
    void player.restore();
    return detach;
  }, [player]);

  const isOpen = loaded !== null;
  useEffect(() => {
    if (!isOpen) return;
    const leave = () => void player.flush();
    const hide = () => document.visibilityState === "hidden" && leave();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
    };
  }, [isOpen, player]);

  useMediaSession(player, state);

  const value = useMemo<Player>(
    () => ({
      ...player,
      playing: loaded
        ? { bookId: loaded.book.id, fileId: loaded.fileId }
        : null,
      book: loaded?.book ?? null,
      line: loaded?.line ?? null,
      isPlaying,
      rate,
      failed,
      sleep,
      sleepSpan,
      backTo,
      moves,
    }),
    [player, loaded, isPlaying, rate, failed, sleep, sleepSpan, backTo, moves],
  );

  return (
    <PlayerSettingsContext.Provider value={settingsValue}>
      <PlayerContext.Provider value={value}>
        <PlayerTimeContext.Provider value={player.time}>
          {children}
          {/* biome-ignore lint/a11y/useMediaCaption: spoken audiobooks have no captions */}
          <audio ref={audioRef} preload="auto" />
        </PlayerTimeContext.Provider>
      </PlayerContext.Provider>
    </PlayerSettingsContext.Provider>
  );
}
