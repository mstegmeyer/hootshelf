import {
  certainChapterAt,
  highlightTints,
  planSelection,
} from "@hootshelf/core";
import { router } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { highlightDecorations } from "../../data/highlights.ts";
import { readerSettings } from "../../data/reader-settings.ts";
import { localDb } from "../../local-db.ts";
import { useNotice } from "../marks/notice.ts";
import { useHighlightRemoved } from "../marks/removed.ts";
import {
  deleteMark,
  draftOf,
  openHighlight,
  saveMark,
  useMarks,
} from "../marks/use-marks.ts";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import type { EngineProps } from "./engine-types.ts";
import type { ReaderSession } from "./reader-session.ts";
import type { ReaderSelection } from "./reader-support";

/** The open EPUB's highlights for the engine, and what to say about them. */
export function useReaderHighlights(
  session: ReaderSession | null,
  look: { theme: "light" | "sepia" | "dark"; ink: string },
) {
  const { t } = useTranslation("marks");
  const offered = useSyncState().highlights;
  const reachable = useServerReachable();
  const marks = useMarks(session?.bookId ?? "").filter(
    (mark) => mark.format === "epub",
  );
  const { notice, show } = useNotice();
  const tell = (message: string, onPress: () => void) =>
    show(message, { label: `${message} · ${t("undo")}`, onPress });

  useHighlightRemoved((mark) =>
    tell(
      !reachable && mark.shared
        ? t("highlightRemovedOffline")
        : t("highlightRemoved"),
      () => saveMark(draftOf(mark)),
    ),
  );

  const stored = JSON.stringify(
    marks.map(({ id, found, colour, note, locator }) => [
      id,
      found,
      colour,
      Boolean(note),
      locator,
    ]),
  );
  // A new array redraws the page, so only for what is drawn.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `stored` is what of `marks` is drawn
  const decorations = useMemo(
    () =>
      highlightDecorations(marks, {
        tints: highlightTints[look.theme],
        ink: look.ink,
      }),
    [stored, look.theme, look.ink],
  );

  const onSelection = (selection: ReaderSelection) => {
    const place = session?.place;
    if (!session || !place) return;
    const plan = planSelection(
      marks,
      selection,
      readerSettings(localDb).highlightColour,
      {
        chapter: certainChapterAt(session.chapters, place.fraction),
        totalProgression: place.fraction,
      },
    );
    if (!plan) return;
    const note = selection.action === "note";
    if (plan.kind === "tooLong") {
      const message = t(plan.what === "notes" ? "notesTooLong" : "tooLong");
      show(message, { label: message, onPress: () => {} });
      return;
    }
    if (plan.kind === "same") {
      router.push(openHighlight(plan.mark.id, note));
      return;
    }
    const id = saveMark({
      bookId: session.bookId,
      format: "epub",
      locator: plan.locator,
      kind: "highlight",
      colour: plan.colour,
      note: plan.note,
      shared: false,
    });
    if (!id) return;
    const { replaced } = plan;
    for (const old of replaced) deleteMark(old.id);
    if (replaced.length > 0) {
      tell(
        replaced.some((old) => old.shared)
          ? t("extendedUnshared")
          : t("extended"),
        () => {
          for (const old of replaced) saveMark(draftOf(old));
          deleteMark(id);
        },
      );
    }
    if (note) router.push(openHighlight(id, true));
  };

  const actions = !offered
    ? []
    : [
        { id: "highlight", label: t("highlightAction") },
        { id: "note", label: t("note") },
        // Android's own menu goes with these.
        ...(process.env.EXPO_OS === "android"
          ? [
              { id: "copy", label: "" },
              { id: "share", label: t("shareSelection") },
              { id: "selectAll", label: "" },
            ]
          : []),
      ];

  const engine: NonNullable<EngineProps["highlights"]> = {
    decorations,
    actions,
    onSelection,
    onTap: (id) => router.push(openHighlight(id)),
  };
  return { engine, notice };
}
