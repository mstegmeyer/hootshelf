import { MutationObserver, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { isUnauthorizedError } from "../../lib/query-client";
import { type Activity, activities } from "../activity/activities";
import { madeOfFile, takeBack } from "../add/take-back";
import { useToastUndo } from "../add/use-toast-undo";
import { usePlayer } from "../audiobooks/player";
import type { Made } from "../books/add-book-flow";
import { bookQuery, refreshCatalogue } from "../books/queries";
import { useFind } from "../find/use-find";
import { useUploadReason } from "./upload-error";
import { settleUpload, type UploadRun, useUploadRuns } from "./upload-runs";

const activityOf = (run: UploadRun) => `upload-${run.id}`;
const formatOf = (run: UploadRun) =>
  run.name.toLowerCase().endsWith(".pdf") ? "PDF" : "EPUB";

/** What the uploads show in the pill, and what follows when one arrives. */
export function UploadEffects() {
  const { t } = useTranslation([
    "uploads",
    "activity",
    "books",
    "audiobooks",
    "common",
  ]);
  const runs = useUploadRuns();
  const reasonOf = useUploadReason();
  const queryClient = useQueryClient();
  const router = useRouter();
  const player = usePlayer();
  const find = useFind();
  const toast = useToast();
  const toastUndo = useToastUndo();
  const seen = useRef(new Map<string, UploadRun>());
  const latestPlayer = useRef(player);
  latestPlayer.current = player;

  useEffect(() => {
    const before = seen.current;
    seen.current = new Map(runs.map((run) => [run.id, run]));
    for (const run of before.values()) {
      // The word of one that arrived stays for a while by itself.
      if (!seen.current.has(run.id) && run.state !== "done") {
        activities.remove(activityOf(run));
      }
    }
    for (const run of runs) {
      if (before.get(run.id) === run) continue;
      activities.set(activity(run));
      if (run.state === "done" && before.get(run.id)?.state !== "done") {
        void arrived(run);
      }
      if (isUnauthorizedError(run.error)) {
        // No mutation carries a run: this one takes its refusal to where an
        // ended session leads to signing in.
        void new MutationObserver(queryClient, {
          mutationFn: () => Promise.reject(run.error),
        })
          .mutate()
          .catch(() => undefined);
      }
    }
  });

  function activity(run: UploadRun): Activity {
    const { bookId, bookTitle: title, state } = run;
    const words = {
      running: t("activity:running.upload"),
      done:
        state === "ready"
          ? t("ready", { name: run.name })
          : t(`done.${run.kind}`, { title }),
    };
    return {
      id: activityOf(run),
      kind: "upload",
      title:
        state === "done"
          ? t("openIt")
          : state === "ready"
            ? t("whichBook")
            : run.name,
      text: words,
      share: run.share,
      waiting: 0,
      state: state === "ready" ? "done" : state,
      stays: state === "ready",
      quiet: state === "done",
      reason: run.error
        ? reasonOf(run.kind, run.error, { title, format: formatOf(run) })
        : undefined,
      open: !bookId
        ? () => find.open({ upload: run.id })
        : () => {
            const opened = router.navigate({
              to: "/books/$bookId",
              params: { bookId },
            });
            // The word of an ended one goes, and the focus would go with it.
            if (state !== "running") {
              void opened.then(() => document.getElementById("main")?.focus());
            }
          },
    };
  }

  /** The player goes on with the new audio, where it had the old. */
  async function reopen({ kind, bookId, replace, fileId }: UploadRun) {
    const playing = latestPlayer.current;
    if (!replace || kind !== "audiobook" || !bookId || !fileId) return;
    if (playing.playing?.bookId !== bookId) return;
    const wasPlaying = playing.isPlaying;
    await playing.close();
    if (!wasPlaying) return;
    const book = await queryClient.fetchQuery({
      ...bookQuery(bookId),
      staleTime: 0,
      retry: false,
    });
    await latestPlayer.current.open(book, fileId);
  }

  async function undo(bookId: string, made: Made) {
    try {
      await takeBack(bookId, made);
    } finally {
      await refreshCatalogue(queryClient);
    }
  }

  async function arrived(run: UploadRun) {
    const { id, kind, replace } = run;
    const format = formatOf(run);
    const made =
      run.undoable && run.bookId && run.fileId
        ? await madeOfFile(run.bookId, run.fileId).catch(() => null)
        : null;
    toast({
      actions: made
        ? [
            {
              label: t("common:action.undo"),
              onClick: () => toastUndo(() => undo(run.bookId as string, made)),
            },
          ]
        : undefined,
      message:
        kind === "ebook"
          ? t(replace ? "books:upload.replaced" : "books:upload.added", {
              format,
            })
          : t(replace ? "audiobooks:add.replaced" : "audiobooks:add.added"),
    });
    // The row stays until the file's own row is there.
    await settleUpload(
      id,
      () => reopen(run),
      () => refreshCatalogue(queryClient),
    );
  }

  return null;
}
