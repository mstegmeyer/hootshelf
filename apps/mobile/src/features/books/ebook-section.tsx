import { useMutation } from "@tanstack/react-query";
import { Directory, File, Paths } from "expo-file-system";
import { usePathname } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Share, StyleSheet, Text, View } from "react-native";
import { createApi } from "../../data/api.ts";
import { isDownloaded, opensHere } from "../../data/downloads.ts";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { RowButton, TextButton } from "../connect/form-controls.tsx";
import { startDownload } from "../downloads/downloads.ts";
import {
  cancelDownload,
  downloadedFileUri,
  removeDownload,
  useDownloadProgress,
} from "../downloads/files.ts";
import { readerDevice, useOpenFile } from "../reader/open-file.ts";
import {
  ApiError,
  callServer,
  errorCode,
  sendUpload,
  Unreachable,
  useErrorMessage,
} from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { getSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import { openBook } from "../shell/chosen-book.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import {
  discard,
  discardUpload,
  formatOf,
  pickEbook,
  UploadError,
} from "./add-book-upload.tsx";
import { NoneBox, Rows, Section } from "./section.tsx";
import { canShareFile, resolveShareUri } from "./share-file.ts";

type BookFile = BookDetail["files"][number];

// Only the last download is kept: by the next one, the share sheet has
// handed it on.
const downloads = new Directory(Paths.cache, "downloads");

/**
 * Downloads an e-book file under the name the server gives it, as the web's
 * download link, for sharing when it is not already downloaded on disk.
 */
async function downloadForShare(fileId: string): Promise<string> {
  const { server, token } = getSession();
  if (server === null || token === null) throw new Unreachable();
  if (downloads.exists) downloads.delete();
  downloads.create();
  try {
    const file = await File.downloadFileAsync(
      createApi(server, token)
        .files[":fileId"].$url({ param: { fileId } })
        .toString(),
      downloads,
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
async function shareFile(fileId: string) {
  const uri = await resolveShareUri(fileId, {
    localUri: downloadedFileUri,
    download: downloadForShare,
  });
  // Android's share sheet takes no files from React Native; its "open with"
  // lists the readers that can take this one.
  if (process.env.EXPO_OS === "android") await new File(uri).preview();
  else await Share.share({ url: uri });
}

/** The book's e-book files, with upload, download and removal, as the web's section. */
export function Ebooks({
  book,
  onLeave,
}: {
  book: BookDetail;
  /** The book is gone from the library. */
  onLeave: () => void;
}) {
  const { t } = useTranslation(["books", "common"]);
  const pathname = usePathname();
  const reachable = useServerReachable();
  /** The upload of the chosen file, kept while the server asks to replace. */
  const sent = useRef<{ file: File; id: string } | null>(null);
  /** Lets go of the chosen file, and of its upload when no book took it. */
  const forget = (file: File, taken: boolean) => {
    discard(file);
    const upload = sent.current;
    sent.current = null;
    if (upload && !taken) void discardUpload(upload.id);
  };
  const upload = useMutation({
    mutationFn: async ({ file, replace }: { file: File; replace: boolean }) => {
      if (sent.current?.file !== file) {
        sent.current = { file, id: await sendUpload(file) };
      }
      const { id } = sent.current;
      await callServer((api) =>
        api.books[":id"].files.$post({
          param: { id: book.id },
          json: { upload: id, replace },
        }),
      );
      await refresh();
    },
    onSettled: (_, error, { file }) => {
      if (errorCode(error) === "format_exists") askToReplace(file);
      else forget(file, !error);
    },
  });

  // Also when the phone did not know of the book's file of that format yet.
  const askToReplace = (file: File) =>
    Alert.alert(
      t("upload.replaceTitle", { format: formatOf(file).toUpperCase() }),
      t("upload.replaceText"),
      [
        {
          text: t("common:form.cancel"),
          style: "cancel",
          onPress: () => {
            upload.reset();
            forget(file, false);
          },
        },
        {
          text: t("upload.replace"),
          onPress: () => upload.mutate({ file, replace: true }),
        },
      ],
    );

  const choose = async () => {
    const file = await pickEbook();
    if (!file) return;
    if (book.files.some((f) => f.format === formatOf(file))) {
      askToReplace(file);
    } else {
      upload.mutate({ file, replace: false });
    }
  };

  const ebookFiles = book.files.filter((file) => file.format !== "audio");

  return (
    <Section
      title={t("ebook.title")}
      aside={
        <TextButton
          label={upload.isPending ? t("ebook.uploading") : t("ebook.upload")}
          disabled={!reachable || upload.isPending}
          onPress={choose}
        />
      }
    >
      {errorCode(upload.error) !== "format_exists" && (
        <UploadError
          error={upload.error}
          onOpenBook={(id) => openBook(pathname, id)}
        />
      )}
      {ebookFiles.length === 0 ? (
        <NoneBox text={t("ebook.none")} />
      ) : (
        <Rows>
          {ebookFiles.map((file, index) => (
            <FileRow
              key={file.id}
              book={book}
              file={file}
              first={index === 0}
              reachable={reachable}
              onLeave={onLeave}
            />
          ))}
        </Rows>
      )}
      {!reachable && <NeedsServerHint />}
    </Section>
  );
}

function FileRow({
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
  const { t } = useTranslation([
    "books",
    "common",
    "downloads",
    "reader",
    "sync",
  ]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const showError = (error: Error) => Alert.alert(errorMessage(error));
  const downloaded = useLocalData((db) => isDownloaded(db, file.id));
  const transfer = useDownloadProgress(file.id);
  // A transfer of a file already on the device (a re-fetch) is not shown.
  const progress = downloaded ? null : transfer;
  const openFile = useOpenFile();
  const readable = opensHere(file, readerDevice);
  const share = useMutation({
    mutationFn: () => shareFile(file.id),
    onError: showError,
  });
  const remove = useMutation({
    mutationFn: () =>
      callServer((api) =>
        api.files[":fileId"].$delete({ param: { fileId: file.id } }),
      ),
    onSuccess: ({ bookKept }) => {
      if (!bookKept) onLeave();
      refresh();
    },
    onError: showError,
  });
  const download = async () => {
    const result = await startDownload({
      fileId: file.id,
      bookId: book.id,
      format: file.format,
      size: file.size,
    });
    if (result === "unreachable") {
      refresh();
      Alert.alert(t("common:errors.network"));
    } else if (result === "refused") {
      Alert.alert(t("common:errors.generic"));
    }
  };
  const last = book.copies.length === 0 && book.files.length === 1;
  const confirmRemove = () =>
    Alert.alert(
      t("ebook.removeTitle"),
      last ? t("ebook.removeLast") : t("ebook.removeText"),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("ebook.removeSubmit"),
          style: "destructive",
          onPress: () => remove.mutate(),
        },
      ],
    );

  const openMenu = () =>
    showActionMenu({
      title: t("ebook.file", {
        format: file.format.toUpperCase(),
        size: format.fileSize(file.size),
      }),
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
          label:
            process.env.EXPO_OS === "android"
              ? t("downloads:openWith")
              : t("downloads:share"),
          disabled: !canShareFile({
            reachable,
            downloaded,
            pending: share.isPending,
          }),
          onPress: () => share.mutate(),
        },
        {
          label: t("ebook.removeSubmit"),
          destructive: true,
          disabled: !reachable || remove.isPending,
          onPress: confirmRemove,
        },
      ],
    });

  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <View style={styles.rowMain}>
        <View style={styles.phone}>
          <View style={styles.phoneButton} />
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle}>
            {t("ebook.file", {
              format: file.format.toUpperCase(),
              size: format.fileSize(file.size),
            })}
          </Text>
          <Text style={styles.rowDetail}>{file.path}</Text>
          {file.isProtected && (
            <Text style={styles.rowDetail}>{t("ebook.protected")}</Text>
          )}
          {file.isProtected && (
            <Text style={styles.rowDetail}>{t("reader:protected")}</Text>
          )}
          {file.format === "pdf" && !readerDevice.opensPdf && (
            <Text style={styles.rowDetail}>{t("reader:pdfNotHere")}</Text>
          )}
          {downloaded && (
            <Text style={styles.rowDetail}>{t("downloads:downloaded")}</Text>
          )}
          {progress !== null && (
            <Text style={styles.rowDetail}>
              {t("downloads:progress", { percent: Math.round(progress * 100) })}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.actions}>
        {readable && (
          <RowButton
            primary
            label={t("reader:read")}
            accessibilityLabel={t("reader:readLabel", {
              format: file.format.toUpperCase(),
            })}
            disabled={progress !== null || (!downloaded && !reachable)}
            onPress={() =>
              openFile({
                fileId: file.id,
                bookId: book.id,
                format: file.format,
                size: file.size,
              })
            }
          />
        )}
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
  // As wide as the web's, so the buttons go below where they do not fit beside.
  rowMain: {
    flexGrow: 1,
    flexBasis: 220,
    minWidth: 220,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.ink,
  },
  rowDetail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  actions: { flexDirection: "row", gap: 8 },
  // The outline of a phone, as the web's e-book icon.
  phone: {
    width: 14,
    height: 20,
    marginHorizontal: 4,
    borderWidth: 1.75,
    borderRadius: 3,
    borderColor: colors.inkMuted,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 2,
  },
  phoneButton: {
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.inkMuted,
  },
});
