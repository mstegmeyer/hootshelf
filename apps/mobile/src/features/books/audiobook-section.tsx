import { useTranslation } from "react-i18next";
import { Alert, Text } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { positionToOpen } from "../../data/positions.ts";
import { useFormat } from "../../format.ts";
import { useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { downloadOrExplain, useRemoveFile } from "../downloads/actions.ts";
import { FileStatusIcon } from "../downloads/file-status-icon.tsx";
import { removeDownload } from "../downloads/files.ts";
import { OpenButtons, useFileDownload } from "../downloads/open-buttons.tsx";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { showActionMenu } from "../shell/action-menu";
import { MoreButton } from "../shell/more-button.tsx";
import { FileLine, rowStylesThemed } from "./section.tsx";

type BookFile = BookDetail["files"][number];

/** An audiobook of the book: its length, "Listen", download and removal. */
export function AudiobookRow({
  book,
  file,
  first,
  reachable,
  onLeave,
}: {
  book: BookDetail;
  file: BookFile;
  first: boolean;
  reachable: boolean;
  onLeave: () => void;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const { t } = useTranslation([
    "audiobooks",
    "books",
    "common",
    "downloads",
    "reader",
    "sync",
  ]);
  const format = useFormat();
  const fileDownload = useFileDownload(file.id, reachable);
  const { downloaded, progress } = fileDownload;
  const resume = useLocalData((db) => positionToOpen(db, file.id) !== null);
  const listen = useOpenAudiobook();
  const listening = useIsListening(file.id);
  const target = {
    fileId: file.id,
    bookId: book.id,
    format: file.format,
    size: file.size,
  };
  const remove = useRemoveFile(book.title, file.id, onLeave);
  const download = () => downloadOrExplain(target);
  const last = book.copies.length === 0 && book.files.length === 1;
  const confirmRemove = () =>
    Alert.alert(t("remove.title"), last ? t("remove.last") : t("remove.text"), [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: t("remove.fromLibrary"),
        style: "destructive",
        onPress: () => remove.mutate({ last, createdAt: file.createdAt }),
      },
    ]);
  const title = t("downloads.row", { size: format.fileSize(file.size) });
  const openMenu = () =>
    showActionMenu({
      title,
      message: reachable ? undefined : t("sync:needsServer"),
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
        {
          label: t("remove.fromLibrary"),
          destructive: true,
          disabled: !reachable || remove.isPending,
          onPress: confirmRemove,
        },
      ],
    });

  return (
    <FileLine
      first={first}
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
        open={{
          label: listening
            ? t("player.pause")
            : resume
              ? t("reader:continue")
              : t("listen"),
          onPress: () => listen(target),
        }}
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
