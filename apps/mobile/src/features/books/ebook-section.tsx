import { useMutation } from "@tanstack/react-query";
import type { File } from "expo-file-system";
import { usePathname } from "expo-router";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Text } from "react-native";
import { opensHere } from "../../data/downloads.ts";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { useThemed } from "../../use-colors.ts";
import {
  downloadOrExplain,
  shareFile,
  useRemoveFile,
} from "../downloads/actions.ts";
import { FileStatusIcon } from "../downloads/file-status-icon.tsx";
import { removeDownload } from "../downloads/files.ts";
import { OpenButtons, useFileDownload } from "../downloads/open-buttons.tsx";
import {
  callServer,
  errorCode,
  sendUpload,
  useErrorMessage,
} from "../server/call.ts";
import { showActionMenu } from "../shell/action-menu";
import { openBook } from "../shell/chosen-book.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh } from "../sync/refresh.ts";
import {
  discard,
  discardUpload,
  formatOf,
  pickEbook,
  UploadError,
} from "./add-book-upload.tsx";
import {
  ebookUploadKey,
  useIsLastFile,
  useIsUploading,
} from "./hold-removal.ts";
import { useReadButton } from "./open-actions.tsx";
import { FileLine, rowStylesThemed } from "./section.tsx";
import { canShareFile } from "./share-file.ts";

type BookFile = BookDetail["files"][number];

/** Uploading an e-book file to the book, from a file's menu or "Add e-book". */
export type EbookUpload = {
  /** Picks a file and sends it, asking first to replace one of its format. */
  choose: () => void;
  pending: boolean;
  /** What went wrong with the last upload, where it shows. */
  error: ReactNode;
};

/** Uploads an e-book file to the book, as the web's `useEbookUpload`. */
export function useEbookUpload(
  bookId: string,
  files: readonly BookFile[],
): EbookUpload {
  const { t } = useTranslation(["books", "common"]);
  const pathname = usePathname();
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
    mutationKey: ebookUploadKey(bookId),
    mutationFn: async ({ file, replace }: { file: File; replace: boolean }) => {
      if (sent.current?.file !== file) {
        sent.current = { file, id: await sendUpload(file) };
      }
      const { id } = sent.current;
      await callServer((api) =>
        api.books[":id"].files.$post({
          param: { id: bookId },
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
    if (files.some((f) => f.format === formatOf(file))) {
      askToReplace(file);
    } else {
      upload.mutate({ file, replace: false });
    }
  };

  return {
    choose: () => void choose(),
    pending: upload.isPending,
    error: errorCode(upload.error) !== "format_exists" && (
      <UploadError
        error={upload.error}
        onOpenBook={(id) => openBook(pathname, id)}
      />
    ),
  };
}

/**
 * An e-book file of the book: download, sharing, replacing and removal. The
 * header opens the book; the row has a "Read" of its own only when the book
 * has several e-book files.
 */
export function EbookRow({
  book,
  file,
  upload,
  showRead,
  reachable,
  onLeave,
}: {
  book: BookDetail;
  file: BookFile;
  upload: EbookUpload;
  showRead: boolean;
  reachable: boolean;
  onLeave: () => void;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const { t } = useTranslation([
    "books",
    "common",
    "downloads",
    "reader",
    "sync",
  ]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const fileDownload = useFileDownload(file.id, reachable);
  const { downloaded, progress } = fileDownload;
  const read = useReadButton(book.id, file);
  const share = useMutation({
    mutationFn: () => shareFile(file.id),
    onError: (error) =>
      showSnackbar({ message: errorMessage(error), tone: "error" }),
  });
  const remove = useRemoveFile(book.title, file.id, onLeave);
  const download = () =>
    downloadOrExplain({
      fileId: file.id,
      bookId: book.id,
      format: file.format,
      size: file.size,
    });
  const last = useIsLastFile(book);
  const stays = useIsUploading(book.id) && last;
  const confirmRemove = () =>
    Alert.alert(
      t("ebook.removeTitle"),
      last ? t("ebook.removeLast") : t("ebook.removeText"),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("ebook.removeFromLibrary"),
          style: "destructive",
          onPress: () =>
            remove.mutate({
              // The server still has a held copy, which nobody added meanwhile.
              last: last && book.copies.length === 0,
              createdAt: file.createdAt,
            }),
        },
      ],
    );

  const openMenu = () =>
    showActionMenu({
      title: t("ebook.file", {
        format: file.format.toUpperCase(),
        size: format.fileSize(file.size),
      }),
      message: !reachable
        ? t("sync:needsServer")
        : stays
          ? t("ebook.staysMeanwhile")
          : file.path,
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
          label: t("contents.newVersion"),
          disabled: !reachable || upload.pending,
          onPress: upload.choose,
        },
        {
          label: t("ebook.remove"),
          destructive: true,
          disabled: !reachable || remove.isPending || stays,
          onPress: confirmRemove,
        },
      ],
    });

  return (
    <FileLine
      icon={<FileStatusIcon kind="ebook" download={fileDownload} />}
      title={t("ebook.name", { format: file.format.toUpperCase() })}
      details={
        <>
          <Text style={rowStyles.rowDetail}>
            {downloaded
              ? `${t("house.onPhone")} · ${t("house.offline")}`
              : format.fileSize(file.size)}
          </Text>
          {file.isProtected && (
            <Text style={rowStyles.rowDetail}>{t("reader:protected")}</Text>
          )}
          {progress !== null && (
            <Text style={rowStyles.rowDetail}>
              {t("downloads:progress", { percent: Math.round(progress * 100) })}
            </Text>
          )}
        </>
      }
    >
      <OpenButtons
        fileId={file.id}
        download={fileDownload}
        open={
          showRead && opensHere(file) ? { ...read, primary: false } : undefined
        }
      >
        <MoreButton
          label={t("downloads:fileMenu", {
            format: file.format.toUpperCase(),
          })}
          onPress={openMenu}
        />
      </OpenButtons>
    </FileLine>
  );
}
