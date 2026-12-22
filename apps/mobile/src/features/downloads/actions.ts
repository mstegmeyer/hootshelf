import { useMutation } from "@tanstack/react-query";
import { Directory, File, Paths } from "expo-file-system";
import { t } from "i18next";
import { Alert, Share } from "react-native";
import { createApi } from "../../data/api.ts";
import type { DownloadTarget } from "../../data/downloads.ts";
import { resolveShareUri } from "../books/share-file.ts";
import {
  ApiError,
  callServer,
  Unreachable,
  useErrorMessage,
} from "../server/call.ts";
import { getSession } from "../session/session.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh, useSyncState } from "../sync/refresh.ts";
import { startDownload } from "./downloads.ts";
import { type DownloadResult, downloadedFileUri } from "./files.ts";
import { explainOutcome } from "./outcome.ts";

/** Downloads a file by hand and, when that fails, tells the person why; answers the outcome so the caller can go on when it is "downloaded". */
export async function downloadOrExplain(
  target: DownloadTarget,
): Promise<DownloadResult> {
  const result = await startDownload(target);
  const explained = explainOutcome(result);
  if (explained) {
    if (explained.refresh) refresh();
    Alert.alert(t(explained.key, { ns: "common" }));
  }
  return result;
}

/**
 * Removes a file from the server, and so from the library; `onLeave` runs
 * when that took the whole book. `last`: the person was told that it does.
 * `createdAt`: of the file the person was asked about, as one stored in its
 * place stays.
 */
export function useRemoveFile(
  bookTitle: string,
  fileId: string,
  onLeave: () => void,
) {
  const errorMessage = useErrorMessage();
  const serverTooOld = useSyncState().update === "server";
  return useMutation({
    mutationFn: async ({ createdAt }: { last: boolean; createdAt: number }) => {
      // It would ignore `createdAt` and delete the replacement.
      if (serverTooOld) throw new Error("The server is too old");
      return callServer((api) =>
        api.files[":fileId"].$delete({
          param: { fileId },
          query: { createdAt: String(createdAt) },
        }),
      );
    },
    onSuccess: ({ removed, bookKept, bookInLibrary }, { last }) => {
      if (!bookKept) onLeave();
      if (!removed) {
        showSnackbar({ message: t("ebook.stays", { ns: "books" }) });
      } else if (last && bookInLibrary) {
        showSnackbar({
          message: t("remove.stays", { ns: "books", title: bookTitle }),
        });
      }
      refresh();
    },
    onError: (error) =>
      Alert.alert(
        serverTooOld
          ? t("status.updateServer", { ns: "sync" })
          : errorMessage(error),
      ),
  });
}

// Only the last download is kept: by the next one, the share sheet has
// handed it on.
const shareDirectory = new Directory(Paths.cache, "downloads");

/**
 * Downloads an e-book file under the name the server gives it, as the web's
 * download link, for sharing when it is not already downloaded on disk.
 */
async function downloadForShare(fileId: string): Promise<string> {
  const { server, token } = getSession();
  if (server === null || token === null) throw new Unreachable();
  if (shareDirectory.exists) shareDirectory.delete();
  shareDirectory.create();
  try {
    const file = await File.downloadFileAsync(
      createApi(server, token)
        .files[":fileId"].$url({ param: { fileId } })
        .toString(),
      shareDirectory,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return file.uri;
  } catch (error) {
    // expo-file-system says only this much about an answer it refused.
    const status = /status (\d+)/.exec(String(error))?.[1];
    if (status) {
      if (Number(status) === 401) refresh();
      throw new ApiError(Number(status), "internal", status, {});
    }
    refresh();
    throw new Unreachable();
  }
}

/**
 * Hands an e-book file to the system's share sheet (on Android, to an app that
 * opens it), sharing directly from disk when already downloaded.
 */
export async function shareFile(fileId: string) {
  const uri = await resolveShareUri(fileId, {
    localUri: downloadedFileUri,
    download: downloadForShare,
  });
  // Android's share sheet takes no files from React Native; its "open with"
  // lists the readers that can take this one.
  if (process.env.EXPO_OS === "android") await new File(uri).preview();
  else await Share.share({ url: uri });
}
