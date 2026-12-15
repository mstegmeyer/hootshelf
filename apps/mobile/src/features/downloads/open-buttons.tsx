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
  /** It is on its way, or neither here nor reachable. */
  openDisabled: boolean;
};

/** Where a file stands for a button that opens it, which downloads it first when needed. */
export function useFileDownload(
  fileId: string,
  reachable: boolean,
): FileDownload {
  const downloaded = useLocalData((db) => isDownloaded(db, fileId));
  const transfer = useDownloadProgress(fileId);
  // A transfer of a file already on the device (a re-fetch) is not shown.
  const progress = downloaded ? null : transfer;
  return {
    downloaded,
    progress,
    openDisabled: progress !== null || (!downloaded && !reachable),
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
 * The book's main action under its title, which downloads the file first when
 * needed ("Read", "Listen"), if `open` is given:
 * disabled while the file's first download runs, with "Cancel" beside it then,
 * and `children` (its "…") there otherwise.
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

/**
 * A file row's buttons: "Download" while the file is not on the device (when
 * it opens here, `open` given), "Cancel" while its first download runs, and
 * the button that opens it ("Read", "Listen") once it is here; then `children`
 * (its "…"). The row's `FileStatusIcon` shows where the file stands.
 */
export function FileRowButtons({
  fileId,
  download,
  reachable,
  onDownload,
  downloadLabel,
  open,
  children,
}: {
  fileId: string;
  download: FileDownload;
  reachable: boolean;
  onDownload: () => void;
  /** For screen readers, naming the file. */
  downloadLabel?: string;
  open?: OpenButton;
  children?: ReactNode;
}) {
  const { t } = useTranslation(["common", "downloads"]);
  return (
    <>
      {download.progress !== null ? (
        <RowButton
          label={t("form.cancel")}
          onPress={() => cancelDownload(fileId)}
        />
      ) : open && download.downloaded ? (
        <RowButton
          primary={open.primary ?? true}
          label={open.label}
          accessibilityLabel={open.accessibilityLabel}
          onPress={open.onPress}
        />
      ) : open ? (
        <RowButton
          label={t("downloads:download")}
          accessibilityLabel={downloadLabel}
          disabled={!reachable}
          onPress={onDownload}
        />
      ) : null}
      {children}
    </>
  );
}
