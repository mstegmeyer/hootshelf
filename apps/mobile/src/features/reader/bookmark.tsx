import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chapterAt } from "../../data/pages.ts";
import { epubMarkLocator, markOnPage } from "../../data/reader-marks.ts";
import { useNotice } from "../marks/notice.ts";
import {
  deleteMark,
  draftOf,
  editNote,
  saveMark,
  useMarks,
} from "../marks/use-marks.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useSyncState } from "../sync/refresh.ts";
import type { ReaderSession } from "./reader-session.ts";

/** The open page's bookmark: whether it has one, and what the button does. */
export function useReaderBookmark(
  session: ReaderSession | null,
  format: string | null,
) {
  const { t } = useTranslation("marks");
  const offered = useSyncState().marks;
  const marks = useMarks(session?.bookId ?? "").filter(
    (mark) => mark.format === format,
  );
  const { notice, show } = useNotice();
  const place = session?.place ?? null;
  const shown = session?.shown ?? null;
  const ready = place !== null && (format === "pdf" || shown !== null);

  const current = () => {
    if (!session || !place) return undefined;
    if (format === "pdf") {
      const first = Number(place.locator);
      return marks.find((mark) => {
        const page = Number(mark.locator);
        return mark.found && page >= first && page < first + session.columns;
      });
    }
    return shown ? markOnPage(marks, place, shown) : undefined;
  };
  const marked = current();

  const toggle = () => {
    if (!session || !place) return;
    if (marked) {
      deleteMark(marked.id);
      show(t("removed"), {
        label: `${t("removed")} · ${t("undo")}`,
        onPress: () => saveMark(draftOf(marked)),
      });
      return;
    }
    let locator = place.locator;
    if (format !== "pdf") {
      if (!shown) return;
      const at = chapterAt(session.chapters, place.fraction);
      const chapter = at === null ? undefined : session.chapters[at]?.title;
      locator = epubMarkLocator(place, shown, chapter);
    }
    const id = saveMark({
      bookId: session.bookId,
      format: format === "pdf" ? "pdf" : "epub",
      locator,
    });
    if (id) {
      show(t("added"), {
        label: t("addNote"),
        onPress: () => router.push(editNote(id)),
      });
    }
  };

  return {
    offered,
    button:
      offered && ready ? { marked: Boolean(marked), onPress: toggle } : null,
    notice,
  };
}

/** The ribbon in the top corner of a bookmarked page while the controls are hidden. */
export function PageRibbon({ color }: { color: string }) {
  const { t } = useTranslation("marks");
  const insets = useSafeAreaInsets();
  return (
    <View
      accessible
      accessibilityLabel={t("pageBookmarked")}
      pointerEvents="none"
      style={[styles.ribbon, { top: Math.max(insets.top - 28, 4) }]}
    >
      <PlatformSymbol name="bookmark.fill" color={color} size={22} />
    </View>
  );
}

const styles = StyleSheet.create({
  ribbon: { position: "absolute", right: 20 },
});
