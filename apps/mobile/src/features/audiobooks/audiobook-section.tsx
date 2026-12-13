import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, Text, View } from "react-native";
import { isDownloaded } from "../../data/downloads.ts";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Rows, Section } from "../books/section.tsx";
import { RowButton } from "../connect/form-controls.tsx";
import { startDownload } from "../downloads/downloads.ts";
import {
  cancelDownload,
  removeDownload,
  useDownloadProgress,
} from "../downloads/files.ts";
import { useOpenAudiobook } from "../player/open-audiobook.ts";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { showActionMenu } from "../shell/action-menu";
import { MoreButton } from "../shell/more-button.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";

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
  const errorMessage = useErrorMessage();
  const downloaded = useLocalData((db) => isDownloaded(db, file.id));
  const transfer = useDownloadProgress(file.id);
  // A transfer of a file already on the device (a re-fetch) is not shown.
  const progress = downloaded ? null : transfer;
  const listen = useOpenAudiobook();
  const target = {
    fileId: file.id,
    bookId: book.id,
    format: file.format,
    size: file.size,
  };
  const remove = useMutation({
    mutationFn: () =>
      callServer((api) =>
        api.books[":id"].files[":fileId"].$delete({
          param: { id: book.id, fileId: file.id },
        }),
      ),
    onSuccess: ({ bookKept }) => {
      if (!bookKept) onLeave();
      refresh();
    },
    onError: (error) => Alert.alert(errorMessage(error)),
  });
  const download = async () => {
    const result = await startDownload(target);
    if (result === "unreachable") {
      refresh();
      Alert.alert(t("common:errors.network"));
    } else if (result === "refused") {
      Alert.alert(t("common:errors.generic"));
    }
  };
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
        downloaded
          ? {
              label: t("downloads:remove"),
              onPress: () => removeDownload(file.id),
            }
          : {
              label: t("downloads:download"),
              disabled: !reachable,
              onPress: download,
            },
        {
          label: t("remove.submit"),
          destructive: true,
          disabled: !reachable || remove.isPending,
          onPress: confirmRemove,
        },
      ],
    });

  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {file.duration ? (
          <Text style={styles.detail}>{format.length(file.duration)}</Text>
        ) : null}
        {downloaded && (
          <Text style={styles.detail}>{t("downloads:downloaded")}</Text>
        )}
        {progress !== null && (
          <Text style={styles.detail}>
            {t("downloads:progress", { percent: Math.round(progress * 100) })}
          </Text>
        )}
      </View>
      <View style={styles.actions}>
        <RowButton
          primary
          label={t("listen")}
          disabled={progress !== null || (!downloaded && !reachable)}
          onPress={() => listen(target)}
        />
        {progress !== null ? (
          <RowButton
            label={t("common:form.cancel")}
            onPress={() => cancelDownload(file.id)}
          />
        ) : (
          <MoreButton
            label={t("downloads:fileMenu", {
              format: file.format.toUpperCase(),
            })}
            onPress={openMenu}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 16,
    rowGap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  text: { flexGrow: 1, flexBasis: 220, minWidth: 220, gap: 2 },
  title: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.ink,
  },
  detail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  actions: { flexDirection: "row", gap: 8 },
});
