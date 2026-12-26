import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import {
  allowMobileData,
  type DownloadTarget,
  findDownload,
  forgetDownload,
  mobileDataAllowed,
  planAutomaticDownloads,
  type TransferWay,
  withoutHeld,
} from "../../data/downloads.ts";
import { localDb } from "../../local-db.ts";
import {
  getSession,
  onSessionChange,
  type Session,
  sessionExpired,
} from "../session/session.ts";
import {
  applyMobileData,
  backgroundJobsToResume,
  type DownloadResult,
  downloadsGeneration,
  dropDownload,
  fetchFile,
  heldFiles,
  isTransferring,
  prepareDownloads,
} from "./files.ts";
import { keepLines } from "./kept-lines.ts";

const sessionChange = () =>
  new Promise<void>((resolve) => {
    const unsubscribe = onSessionChange(() => {
      unsubscribe();
      resolve();
    });
  });

/**
 * Fetches a file in the current session, or once the same person has signed
 * in again. The first 401 may be for the token of an earlier session, which a
 * download left from it still sends; the second is for the current one.
 */
async function fetchInSession(
  file: DownloadTarget,
  how: TransferWay,
): Promise<DownloadResult> {
  const started = downloadsGeneration();
  let refused: Session | null = null;
  while (downloadsGeneration() === started) {
    const session = getSession();
    if (session.server === null || session.token === null) {
      await sessionChange();
      continue;
    }
    const result = await fetchFile(file, how, session.server, session.token);
    if (result === "downloaded" && file.format === "audio") {
      void keepLines(file.fileId);
    }
    if (result !== "unauthorized") return result;
    if (refused === session && getSession() === session) sessionExpired();
    refused = session;
  }
  return "cancelled";
}

/** Downloads a file by hand, over any network; joins a running download of it and makes it a hand one. */
export const startDownload = (file: DownloadTarget) =>
  fetchInSession(file, "hand");

async function mayFetchByItself() {
  const { type } = await getNetworkStateAsync();
  return type === NetworkStateType.WIFI || mobileDataAllowed(localDb);
}

/**
 * Fetches the audiobook that plays from the server, also one whose download
 * the person removed, unless they cancelled it since the first try (`again`).
 * Only runs where the automatic downloads may; false when the network was in
 * the way.
 */
export async function downloadWhileListening(
  file: DownloadTarget,
  again: boolean,
): Promise<boolean> {
  if (findDownload(localDb, file.fileId)?.how === "declined") {
    if (again) return true;
    forgetDownload(localDb, file.fileId);
  }
  if (!(await mayFetchByItself().catch(() => false))) return false;
  return (await fetchInSession(file, "listen")) !== "unreachable";
}

let running = false;

/**
 * After a refresh or a change of the setting for mobile data: takes up the
 * downloads of an earlier launch, then removes and fetches files as
 * `planAutomaticDownloads` says, one at a time, on Wi-Fi unless mobile data is
 * allowed. A call while a pass runs does nothing.
 */
export async function downloadAutomatically(userId: string): Promise<void> {
  if (running) return;
  running = true;
  const started = downloadsGeneration();
  const tried = new Set<string>();
  try {
    prepareDownloads(userId);
    // Downloads of an earlier launch are taken up again, so that they show and finish.
    for (const job of backgroundJobsToResume()) {
      void fetchInSession(job.target, job.how);
    }
    // Planned again before each file, so that a removal, a status change or
    // signing out during the pass counts.
    while (downloadsGeneration() === started) {
      const plan = withoutHeld(
        planAutomaticDownloads(localDb, userId),
        heldFiles(),
      );
      for (const fileId of plan.remove) dropDownload(fileId);
      const next = plan.fetch.find(
        ({ fileId }) => !tried.has(fileId) && !isTransferring(fileId),
      );
      if (!next) return;
      if (!(await mayFetchByItself())) return;
      if (downloadsGeneration() !== started) return;
      tried.add(next.fileId);
      if ((await fetchInSession(next, next.how)) === "unreachable") return;
    }
  } catch {
    // The next refresh plans again.
  } finally {
    running = false;
  }
}

/** The person's choice for automatic downloads, which also counts for those under way. */
export function setMobileData(allowed: boolean) {
  allowMobileData(localDb, allowed);
  applyMobileData();
  const { user } = getSession();
  if (user) void downloadAutomatically(user.id);
}
