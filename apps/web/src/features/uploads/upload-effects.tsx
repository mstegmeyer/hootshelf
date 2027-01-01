import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { type Activity, activities } from "../activity/activities";
import { usePlayer } from "../audiobooks/player";
import { bookQuery, refreshCatalogue } from "../books/queries";
import { useUploadReason } from "./upload-error";
import { dismissUpload, type UploadRun, useUploadRuns } from "./upload-runs";

const activityOf = (run: UploadRun) => `upload-${run.id}`;

/** What the uploads show in the pill, and what follows when one arrives. */
export function UploadEffects() {
  const { t } = useTranslation(["uploads", "activity", "books", "audiobooks"]);
  const runs = useUploadRuns();
  const reasonOf = useUploadReason();
  const queryClient = useQueryClient();
  const router = useRouter();
  const player = usePlayer();
  const toast = useToast();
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
      reason: run.error ? reasonOf(run.kind, run.error) : undefined,
      open: bookId
        ? () => {
            const opened = router.navigate({
              to: "/books/$bookId",
              params: { bookId },
            });
            // The word of an ended one goes, and the focus would go with it.
            if (state !== "running") {
              void opened.then(() => document.getElementById("main")?.focus());
            }
          }
        : null,
    };
  }

  async function arrived({
    id,
    kind,
    name,
    bookId,
    replace,
    fileId,
  }: UploadRun) {
    if (!bookId || !fileId) return;
    const playing = latestPlayer.current;
    if (replace && kind === "audiobook" && playing.playing?.bookId === bookId) {
      const wasPlaying = playing.isPlaying;
      await playing.close();
      if (wasPlaying) {
        const book = await queryClient.fetchQuery({
          ...bookQuery(bookId),
          staleTime: 0,
        });
        void latestPlayer.current.open(book, fileId);
      }
    }
    const format = name.toLowerCase().endsWith(".pdf") ? "PDF" : "EPUB";
    toast({
      message:
        kind === "ebook"
          ? t(replace ? "books:upload.replaced" : "books:upload.added", {
              format,
            })
          : t(replace ? "audiobooks:add.replaced" : "audiobooks:add.added"),
    });
    // The row stays until the file's own row is there.
    await refreshCatalogue(queryClient);
    dismissUpload(id);
  }

  return null;
}
