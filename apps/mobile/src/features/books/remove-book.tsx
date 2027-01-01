import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, type HostInstance, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { removeBooks } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { HeldRow } from "../shell/held-row.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { saveChange } from "../sync/save-change.ts";
import {
  dropCopies,
  removalOf,
  useHoldBook,
  useIsUploading,
} from "./hold-removal.ts";
import { heldBook } from "./removal.ts";

/**
 * "Remove from library": removes the book with all its copies and files,
 * offline too. As on the web, it asks only when files are deleted with it, and
 * otherwise offers "Undo". A book somebody has read or borrowed stays in the
 * reading histories.
 */
export function useRemoveBook(book: BookDetail, onLeave: () => void) {
  const { t } = useTranslation(["books", "common"]);
  const format = useFormat();
  const hold = useHoldBook();
  const isUploading = useIsUploading(book.id);
  const copies = book.copies.length;
  const ebook = book.files.some((file) => file.format !== "audio");
  const audiobook = book.files.some((file) => file.format === "audio");
  const what = [
    copies > 0 && t("remove.copies", { count: copies }),
    ebook && t("remove.ebooks", { count: 1 }),
    audiobook && t("remove.audiobooks", { count: 1 }),
  ].filter((part): part is string => Boolean(part));
  const summary = [
    t("remove.summary", { count: 1 }),
    what.length > 0 && t("remove.with", { what: format.list(what) }),
  ]
    .filter(Boolean)
    .join(" ");

  const tellLent = () =>
    showSnackbar({
      message: t("remove.lent", { title: book.title }),
      tone: "error",
    });
  const remove = () => {
    const refused = saveChange((db, actor) =>
      removeBooks(db, actor, removalOf(book)),
    );
    if (refused === "copy_lent") return tellLent();
    // Removed, or already gone from the copy.
    dropCopies(book);
    onLeave();
  };
  const confirm = () =>
    Alert.alert(
      t("remove.title", { count: 1 }),
      `${summary}\n\n${t("remove.history")}`,
      [
        { text: t("common:form.cancel"), style: "cancel" },
        { text: t("remove.submit"), style: "destructive", onPress: remove },
      ],
    );

  const asks = book.files.length > 0;
  const press = () => {
    if (book.copies.some((copy) => copy.loan)) return tellLent();
    if (asks) return confirm();
    hold(book);
    onLeave();
  };

  return {
    label: t(asks ? "remove.action" : "remove.actionNow"),
    disabled: isUploading,
    press,
  };
}

/** "Undo" of a removal, for whoever opens the book again meanwhile. */
export function RemovedBook({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  const name = useRef<HostInstance>(null);
  return (
    <HeldRow
      held={heldBook(book.id)}
      label={t("copies.removedBook", { title: book.title })}
      nameRef={name}
    >
      <View />
    </HeldRow>
  );
}
