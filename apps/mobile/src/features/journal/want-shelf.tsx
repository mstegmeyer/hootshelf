import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { listWanted } from "../../data/reading.ts";
import { type WantedPlace, wantedPlaces } from "../../data/wanted-places.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { openFind } from "../find/open-find.ts";
import { useIsCleared } from "../reading/clear-status.ts";
import { placeNow, stillWanted } from "../reading/still-wanted.ts";
import { useSession } from "../session/session.ts";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { useHeld } from "../sync/held.ts";
import { useWaitingIds } from "../sync/waiting-mark.tsx";
import { CoverRow } from "./cover-row.tsx";
import { JournalSection } from "./journal-section.tsx";

/** The books one wants to read, in one's own order, each with where it is. */
export function useWantedBooks() {
  const userId = useSession().user?.id ?? "";
  const { items } = useLocalData((db) => listWanted(db, userId));
  const places = useLocalData((db) => wantedPlaces(db, userId));
  const isCleared = useIsCleared();
  const { has } = useHeld();
  const waiting = useWaitingIds().readings;
  const placeText = usePlaceText();
  return stillWanted(items, isCleared).map((item) => ({
    ...item,
    place: placeText(
      placeNow(
        item.book.id,
        places.get(item.book.id) ?? { kind: "outside" },
        has,
      ),
    ),
    waiting: waiting.has(item.id),
  }));
}

export type WantedBook = ReturnType<typeof useWantedBooks>[number];

function usePlaceText() {
  const { t } = useTranslation(["journal", "reading", "library", "downloads"]);
  return (place: WantedPlace) => {
    switch (place.kind) {
      case "shelf":
        return place.name;
      case "here":
        return t("downloads:files");
      case "borrowed":
        return t("reading:borrowedFrom", { name: place.name });
      case "home":
        return t("reading:finished.inLibrary");
      case "file":
        return t(`library:format.${place.format}`);
      case "lent":
        return t("want.lent", { name: place.name });
      case "outside":
        return t("reading:notInLibrary");
    }
  };
}

/** The reading list as a shelf to choose the next book from. */
export function WantShelf() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "reading", "common"]);
  const format = useFormat();
  const wanted = useWantedBooks();
  const title = t("reading:want.title");
  const all = t("want.all", { value: format.number(wanted.length) });
  return (
    <JournalSection
      title={title}
      aside={
        wanted.length > 1 && (
          <TextButton
            label={all}
            accessibilityLabel={`${all}, ${title}`}
            onPress={() => router.push("/journal/want")}
          />
        )
      }
    >
      {wanted.length === 0 ? (
        <View style={styles.none}>
          <Text style={styles.empty}>{t("want.empty")}</Text>
          <TextButton
            label={t("common:nav.addBook")}
            onPress={() => openFind()}
          />
        </View>
      ) : (
        <CoverRow
          books={wanted.map(({ id, book, place, waiting }) => ({
            key: id,
            book,
            line: place,
            waiting,
          }))}
          says="place"
          onOpen={(bookId) => openBook(rootPath.journal, bookId)}
        />
      )}
    </JournalSection>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    none: { alignItems: "flex-start", gap: 8 },
    empty: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
  }),
);
