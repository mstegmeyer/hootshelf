import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import {
  type DownloadTarget,
  mobileDataAllowed,
  planAutomaticDownloads,
  withoutHeld,
} from "../../data/downloads.ts";
import { localDb } from "../../local-db.ts";
import { getSession, sessionExpired } from "../session/session.ts";
import {
  backgroundJobsToResume,
  type DownloadResult,
  downloadsGeneration,
  dropDownload,
  fetchFile,
  heldFiles,
  isTransferring,
  prepareDownloads,
} from "./files.ts";

const expireIfCurrent = (server: string, token: string) => () => {
  if (getSession().server === server && getSession().token === token) {
    sessionExpired();
  }
};

/** Downloads a file by hand, over any network; joins a running download of it and makes it a hand one. */
export async function startDownload(
  file: DownloadTarget,
): Promise<DownloadResult> {
  const { server, token } = getSession();
  if (server === null || token === null) return "unreachable";
  return fetchFile(file, "hand", server, token, expireIfCurrent(server, token));
}

let running = false;

/**
 * After a refresh: takes up the downloads of an earlier launch, then removes
 * and fetches files as `planAutomaticDownloads` says, one at a time, on Wi-Fi
 * unless mobile data is allowed. A call while a pass runs does nothing.
 */
export async function downloadAutomatically(
  server: string,
  token: string,
  userId: string,
): Promise<void> {
  if (running) return;
  running = true;
  const started = downloadsGeneration();
  const tried = new Set<string>();
  try {
    prepareDownloads(userId);
    // Downloads of an earlier launch are taken up again, so that they show and finish.
    for (const job of backgroundJobsToResume()) {
      void fetchFile(
        job.target,
        job.how,
        server,
        token,
        expireIfCurrent(server, token),
        job.part,
      );
    }
    // Planned again before each file, so that a removal, a status change or
    // signing out during the pass counts.
    while (
      downloadsGeneration() === started &&
      getSession().server === server &&
      getSession().token === token
    ) {
      const plan = withoutHeld(
        planAutomaticDownloads(localDb, userId),
        heldFiles(),
      );
      for (const fileId of plan.remove) dropDownload(fileId);
      const next = plan.fetch.find(
        ({ fileId }) => !tried.has(fileId) && !isTransferring(fileId),
      );
      if (!next) return;
      const { type } = await getNetworkStateAsync();
      if (type !== NetworkStateType.WIFI && !mobileDataAllowed(localDb)) return;
      if (downloadsGeneration() !== started) return;
      tried.add(next.fileId);
      if (
        (await fetchFile(
          next,
          next.how,
          server,
          token,
          expireIfCurrent(server, token),
        )) === "unreachable"
      ) {
        return;
      }
    }
  } catch {
    // The next refresh plans again.
  } finally {
    running = false;
  }
}
