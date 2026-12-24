import { certainChapterAt } from "@hootshelf/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  epubMarkLocator,
  markOnPage,
  showsPlace,
} from "../../data/reader-marks.ts";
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
    (mark) => mark.format === format && mark.kind === "bookmark",
  );
  const { notice, show } = useNotice();
  const place = session?.place ?? null;
  const shown = session?.shown ?? null;
  // Until the page's text has followed the place, there is nothing to keep.
  const ready =
    place !== null &&
    (format === "pdf" || (shown !== null && showsPlace(place, shown)));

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
    if (!session || !place || !ready) return;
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
      const chapter = certainChapterAt(session.chapters, place.fraction);
      locator = epubMarkLocator(session.files, place, shown, chapter);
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
      offered && place
        ? { marked: Boolean(marked), disabled: !ready, onPress: toggle }
        : null,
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
