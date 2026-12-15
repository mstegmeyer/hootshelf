import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { downloadOrExplain, useRemoveFile } from "../downloads/actions.ts";
import { FileStatusIcon } from "../downloads/file-status-icon.tsx";
import { removeDownload } from "../downloads/files.ts";
import { FileRowButtons, useFileDownload } from "../downloads/open-buttons.tsx";
import { useIsListening, useOpenAudiobook } from "../player/open-audiobook.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { showActionMenu } from "../shell/action-menu";
import { MoreButton } from "../shell/more-button.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { Rows, rowStyles, Section } from "./section.tsx";

type BookFile = BookDetail["files"][number];

/** The book's audiobook: its length and size, with "Listen", download and removal. */
export function Audiobook({
  book,
  onLeave,
}: {
  book: BookDetail;
  /** The book is gone from the library. */
  onLeave: () => void;
}) {
  const { t } = useTranslation("books");
  const reachable = useServerReachable();
  const files = book.files.filter((file) => file.format === "audio");
  if (files.length === 0) return null;

  return (
    <Section title={t("audiobook.title")}>
      <Rows>
        {files.map((file, index) => (
          <AudiobookRow
            key={file.id}
            book={book}
            file={file}
            first={index === 0}
            reachable={reachable}
            onLeave={onLeave}
          />
        ))}
      </Rows>
      {!reachable && <NeedsServerHint />}
    </Section>
  );
}

function AudiobookRow({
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
  const { t } = useTranslation(["audiobooks", "common", "downloads", "sync"]);
  const format = useFormat();
  const fileDownload = useFileDownload(file.id, reachable);
  const { downloaded, progress } = fileDownload;
  const listen = useOpenAudiobook();
  const listening = useIsListening(file.id);
  const target = {
    fileId: file.id,
    bookId: book.id,
    format: file.format,
    size: file.size,
  };
  const remove = useRemoveFile(file.id, onLeave);
  const download = () => downloadOrExplain(target);
  const last = book.copies.length === 0 && book.files.length === 1;
  const confirmRemove = () =>
    Alert.alert(t("remove.title"), last ? t("remove.last") : t("remove.text"), [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: t("remove.submit"),
        style: "destructive",
        onPress: () => remove.mutate(),
      },
    ]);
  const title = t("downloads.row", { size: format.fileSize(file.size) });
  const openMenu = () =>
    showActionMenu({
      title,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        // It downloads from the row's button.
        ...(downloaded
          ? [
              {
                label: t("downloads:remove"),
                onPress: () => removeDownload(file.id),
              },
            ]
          : []),
        {
          label: t("remove.submit"),
          destructive: true,
          disabled: !reachable || remove.isPending,
          onPress: confirmRemove,
        },
      ],
    });

  return (
    <View style={[rowStyles.row, !first && rowStyles.rowLine]}>
      <View style={rowStyles.rowMain}>
        <FileStatusIcon kind="audio" download={fileDownload} />
        <View style={styles.rowText}>
          <Text style={rowStyles.rowTitle}>{title}</Text>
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
        </View>
      </View>
      <View style={rowStyles.actions}>
        <FileRowButtons
          fileId={file.id}
          download={fileDownload}
          reachable={reachable}
          onDownload={() => void download()}
          open={{
            label: listening ? t("player.pause") : t("listen"),
            onPress: () => listen(target),
          }}
        >
          <MoreButton
            label={t("downloads:fileMenu", {
              format: file.format.toUpperCase(),
            })}
            onPress={openMenu}
          />
        </FileRowButtons>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rowText: { flex: 1, gap: 2 },
});
