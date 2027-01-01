import { actionTimes } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { BookDetail } from "../../data/library.ts";
import { callServer, useErrorMessage } from "../server/call.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh } from "../sync/refresh.ts";
import { useHoldCopy } from "./hold-removal.ts";

/** Makes a copy at a place, which the server does, and offers to remove it. */
export function useAddCopy(book: BookDetail, onLeave: () => void = () => {}) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const { removeCopy } = useHoldCopy(book, onLeave);
  const mutation = useMutation({
    mutationFn: async (locationId: string | null) => {
      const before = new Set(book.copies.map((copy) => copy.id));
      const after = await callServer((api) =>
        api.books[":id"].copies.$post({
          param: { id: book.id },
          json: { locationId, format: null, note: "" },
        }),
      );
      await refresh();
      return after.copies.find((copy) => !before.has(copy.id))?.id;
    },
    onSuccess: (copyId) =>
      showSnackbar({
        message: t("house.copyAdded"),
        undoMs: copyId ? actionTimes.undo : undefined,
        action: copyId
          ? {
              label: t("common:action.undo"),
              onPress: () => removeCopy(copyId),
            }
          : undefined,
      }),
  });
  return {
    add: mutation.mutate,
    pending: mutation.isPending,
    error: mutation.error ? errorMessage(mutation.error) : null,
  };
}
