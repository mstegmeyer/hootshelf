import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert, Text } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { useThemed } from "../../use-colors.ts";
import { downloadOrExplain, useRemoveFile } from "../downloads/actions.ts";
import { FileStatusIcon } from "../downloads/file-status-icon.tsx";
import { removeDownload } from "../downloads/files.ts";
import { OpenButtons, useFileDownload } from "../downloads/open-buttons.tsx";
import { useIsListening } from "../player/open-audiobook.ts";
import { showActionMenu } from "../shell/action-menu";
import { MoreButton } from "../shell/more-button.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { transcriptQuery } from "../transcripts/queries.ts";
import { useIsLastFile, useIsUploading } from "./hold-removal.ts";
import { useListenButton } from "./open-actions.tsx";
import { FileLine, rowStylesThemed } from "./section.tsx";

type BookFile = BookDetail["files"][number];

/**
 * An audiobook of the book: its length, download and removal. The header
 * plays it.
 */
export function AudiobookRow({
  book,
  file,
  showListen,
  reachable,
  onLeave,
}: {
  book: BookDetail;
  file: BookFile;
  showListen: boolean;
  reachable: boolean;
  onLeave: () => void;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const { t } = useTranslation([
    "audiobooks",
    "books",
    "common",
    "downloads",
    "sync",
    "transcripts",
  ]);
  const format = useFormat();
  const listening = useIsListening(file.id);
  const fileDownload = useFileDownload(file.id, reachable || listening, true);
  const { downloaded, progress } = fileDownload;
  const listen = useListenButton(book.id, file);
  const remove = useRemoveFile(book.title, file.id, onLeave);
  const download = () =>
    downloadOrExplain({
      fileId: file.id,
      bookId: book.id,
      format: file.format,
      size: file.size,
    });
  const offersTranscripts = useSyncState().transcripts;
  const { data: state } = useQuery({
    ...transcriptQuery(file.id),
    enabled: offersTranscripts && reachable,
  });
  const last = useIsLastFile(book);
  const stays = useIsUploading(book.id) && last;
  const confirmRemove = () =>
    Alert.alert(t("remove.title"), last ? t("remove.last") : t("remove.text"), [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: t("remove.fromLibrary"),
        style: "destructive",
        onPress: () =>
          remove.mutate({
            // The server still has a held copy, which nobody added meanwhile.
            last: last && book.copies.length === 0,
            createdAt: file.createdAt,
          }),
      },
    ]);
  const title = t("downloads.row", { size: format.fileSize(file.size) });
  const openMenu = () =>
    showActionMenu({
      title,
      message: !reachable
        ? t("sync:needsServer")
        : stays
          ? t("books:ebook.staysMeanwhile")
          : undefined,
      cancel: t("common:form.cancel"),
      actions: [
        // Without opening it, to have it for later.
        downloaded
          ? {
              label: t("downloads:remove"),
              onPress: () => removeDownload(file.id),
            }
          : {
              label: t("downloads:download"),
              disabled: !reachable || progress !== null,
              onPress: () => void download(),
            },
        ...(state?.transcript
          ? [
              {
                label: t("transcripts:searchLine"),
                disabled: !reachable && !downloaded,
                onPress: () =>
                  router.push({
                    pathname: "/player",
                    params: { bookId: book.id, fileId: file.id, search: "1" },
                  }),
              },
            ]
          : []),
        {
          label: t("remove.action"),
          destructive: true,
          disabled: !reachable || remove.isPending || stays,
          onPress: confirmRemove,
        },
      ],
    });

  return (
    <FileLine
      icon={<FileStatusIcon kind="audio" download={fileDownload} />}
      title={t("books:audiobook.title")}
      details={
        <>
          {file.duration ? (
            <Text style={rowStyles.rowDetail}>
              {format.length(file.duration)}
            </Text>
          ) : null}
          {progress !== null && (
            <Text style={rowStyles.rowDetail}>
              {t("downloads:progress", {
                percent: Math.round(progress * 100),
              })}
            </Text>
          )}
        </>
      }
    >
      <OpenButtons
        fileId={file.id}
        download={fileDownload}
        open={showListen ? { ...listen, primary: false } : undefined}
      >
        <MoreButton
          label={t("downloads:fileMenu", {
            format: t("books:audiobook.title"),
          })}
          onPress={openMenu}
        />
      </OpenButtons>
    </FileLine>
  );
}
