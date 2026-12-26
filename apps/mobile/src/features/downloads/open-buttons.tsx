import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isDownloaded } from "../../data/downloads.ts";
import { useLocalData } from "../../use-local-data.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { cancelDownload, useDownloadProgress } from "./files.ts";

export type FileDownload = {
  downloaded: boolean;
  /** How far its first download is, 0 to 1, or null when none runs. */
  progress: number | null;
  /** It is on its way and does not stream, or neither here nor reachable. */
  openDisabled: boolean;
};

/** Where a file stands for a button that opens it, which downloads it first when needed or, with `streams`, does not wait for it. */
export function useFileDownload(
  fileId: string,
  reachable: boolean,
  streams = false,
): FileDownload {
  const downloaded = useLocalData((db) => isDownloaded(db, fileId));
  const transfer = useDownloadProgress(fileId);
  // A transfer of a file already on the device (a re-fetch) is not shown.
  const progress = downloaded ? null : transfer;
  return {
    downloaded,
    progress,
    openDisabled:
      (progress !== null && !streams) || (!downloaded && !reachable),
  };
}

/** The button that opens a file, as `OpenButtons` takes it. */
export type OpenButton = {
  label: string;
  accessibilityLabel?: string;
  primary?: boolean;
  onPress: () => void;
};

/**
 * A file's button ("Read", "Listen"), if `open` is given, with "Cancel" beside
 * it while the first download runs, and `children` (its "…") there otherwise.
 */
export function OpenButtons({
  fileId,
  download,
  open,
  children,
}: {
  fileId: string;
  download: FileDownload;
  open?: OpenButton;
  children?: ReactNode;
}) {
  const { t } = useTranslation("common");
  return (
    <>
      {open && (
        <RowButton
          primary={open.primary ?? true}
          label={open.label}
          accessibilityLabel={open.accessibilityLabel}
          disabled={download.openDisabled}
          onPress={open.onPress}
        />
      )}
      {download.progress !== null ? (
        <RowButton
          label={t("form.cancel")}
          onPress={() => cancelDownload(fileId)}
        />
      ) : (
        children
      )}
    </>
  );
}
