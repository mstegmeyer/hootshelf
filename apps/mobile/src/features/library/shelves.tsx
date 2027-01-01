import { actionTimes, formatPath } from "@hootshelf/core";
import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { type ReactElement, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { loadLocations, pathsOf } from "../../data/locations.ts";
import { moveCopies } from "../../data/queue.ts";
import { listChecks } from "../../data/shelf-check.ts";
import {
  listShelves,
  type ShelfCopy,
  type SpineBook,
  standsAt,
} from "../../data/shelves.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { usePageEnd } from "../player/mini-player.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { useChosenBook } from "../shell/chosen-book.ts";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { pageMargin } from "../shell/layout.ts";
import { useIsBeside } from "../shell/pane-width.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { titleFont } from "../shell/title-font.ts";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { heldDeletions } from "../sync/held.ts";
import { usePullToRefresh, useServerReachable } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { CoverStand, StandingCover } from "./cover-stand.tsx";
import { useLibraryQuery } from "./library-query.ts";
import { toggleRoom, useFoldedRooms } from "./library-view.ts";
import { LibraryViewSwitch } from "./library-view-switch.tsx";
import { type ShelfItem, shelfItems } from "./shelf-items.ts";
import { ShelfRow } from "./shelf-row.tsx";

const shelfKinds = ["book:", "copy:", "file:"];

/** The ids of what is about to go, as a text that changes only with them. */
const goingFromShelves = () =>
  [...heldDeletions.keys()]
    .filter((key) => shelfKinds.some((kind) => key.startsWith(kind)))
    .map((key) => key.slice(key.indexOf(":") + 1))
    .join();

function useShelves() {
  const userId = useSession().user?.id ?? "";
  const today = useToday();
  const q = useLibraryQuery().q ?? "";
  const going = useSyncExternalStore(heldDeletions.subscribe, goingFromShelves);
  return useLocalData((db) =>
    listShelves(db, userId, today, { q, going: new Set(going.split(",")) }),
  );
}

const noFolds: ReadonlySet<string> = new Set();

/** The library as it stands at home: rooms with their shelves, each with its books. */
export function Shelves({
  nothingFound,
  emptyLibrary,
}: {
  /** Shown when the search finds no book. */
  nothingFound: ReactElement;
  /** Shown while there is neither a book nor a place. */
  emptyLibrary: ReactElement;
}) {
  const styles = useThemed(themedStyles);
  const shelves = useShelves();
  const search = useLibraryQuery().q?.trim() ?? "";
  const searching = search !== "";
  const folded = useFoldedRooms();
  const checks = useLocalData(listChecks);
  const chosen = useChosenBook("library");
  const shownBook = useIsBeside() ? chosen : null;
  const putAway = usePutAway();
  const { refreshing, onRefresh } = usePullToRefresh();
  const { inset, scroll } = usePageEnd();

  // What a search finds shows in folded rooms too.
  const items = searching
    ? shelfItems(shelves, noFolds, [])
    : shelfItems(
        shelves,
        folded,
        checks.map(({ locationId }) => locationId),
      );
  const withoutPlaces = !searching && shelves.rooms.length === 0;

  return (
    <FlashList
      {...scroll}
      data={items}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.type}
      extraData={{ checks, shownBook, search }}
      renderItem={({ item }) => {
        switch (item.type) {
          case "room":
            return (
              <RoomHeading
                name={item.room.name}
                open={item.open}
                onFold={
                  searching ? undefined : () => toggleRoom(item.room.locationId)
                }
              />
            );
          case "shelf":
            return (
              <ShelfRow
                // Otherwise a row that the list uses again for another shelf,
                // or for the few books that a search leaves, would stay
                // scrolled as far as before.
                key={`${item.shelf.locationId} ${search}`}
                room={item.room}
                shelf={item.shelf}
                check={checks.find(
                  (check) => check.locationId === item.shelf.locationId,
                )}
                shownBook={shownBook}
              />
            );
          case "stand":
            return <StandHeading item={item} searching={searching} />;
          case "withoutPlace":
            return (
              <CoverStand
                key={search}
                items={item.copies}
                keyOf={(copy) => copy.copyId}
                renderItem={(copy) => (
                  <StandingCover book={copy.book} lent={copy.lent}>
                    <PutAway copy={copy} onPress={() => putAway(copy)} />
                  </StandingCover>
                )}
              />
            );
          case "onDevices":
            return (
              <CoverStand
                key={search}
                items={item.books}
                keyOf={(book) => book.id}
                renderItem={(book) => (
                  <StandingCover book={book}>
                    <Formats book={book} />
                  </StandingCover>
                )}
              />
            );
        }
      }}
      ListHeaderComponent={
        <View style={styles.head}>
          <LibraryViewSwitch />
          {withoutPlaces && items.length > 0 && <NoPlaces />}
        </View>
      }
      ListEmptyComponent={searching ? nothingFound : emptyLibrary}
      contentInsetAdjustmentBehavior="automatic"
      // Folding a room must not move the page to wherever its first row is now.
      maintainVisibleContentPosition={{ disabled: true }}
      contentContainerStyle={{ paddingBottom: 24 + inset }}
      keyboardDismissMode="on-drag"
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );
}

/** The heading of a room, which folds what is below it. */
function RoomHeading({
  name,
  open,
  onFold,
}: {
  name: string;
  open: boolean;
  /** Not while searching, when every room with a match is open. */
  onFold: (() => void) | undefined;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole={onFold ? "button" : "header"}
      accessibilityState={onFold && { expanded: open }}
      disabled={!onFold}
      onPress={onFold}
      style={({ pressed }) => [styles.room, pressed && styles.pressed]}
    >
      <Text style={styles.roomName}>{name}</Text>
      {onFold && <Chevron direction={open ? "down" : "right"} />}
    </Pressable>
  );
}

function StandHeading({
  item: { stand, open },
  searching,
}: {
  item: ShelfItem & { type: "stand" };
  searching: boolean;
}) {
  const { t } = useTranslation("library");
  return (
    <RoomHeading
      name={t(`shelves.${stand}`)}
      open={open}
      onFold={searching ? undefined : () => toggleRoom(stand)}
    />
  );
}

/** Asks where a copy stands and puts it there. */
function usePutAway() {
  const { t } = useTranslation(["shelf-check", "common"]);
  const pick = usePickSheet();
  const move = (copyId: string, locationId: string | null) => {
    const refused = saveChange((db, actor) =>
      moveCopies(db, actor, [{ copyId, locationId }]),
    );
    if (refused) {
      showSnackbar({ message: t("common:errors.generic"), tone: "error" });
    }
    return !refused;
  };

  return ({ copyId, book }: ShelfCopy) =>
    pick({
      kind: "place",
      title: t("where"),
      subtitle: book.title,
      value: null,
      allowNew: true,
      onPick: (locationId) => {
        if (!locationId || !move(copyId, locationId)) return;
        const path = pathsOf(loadLocations(localDb)).get(locationId) ?? [];
        showSnackbar({
          message: t("moved", { place: formatPath(path) }),
          undoMs: actionTimes.undo,
          action: {
            label: t("common:action.undo"),
            onPress: () => {
              // Not when somebody has put it elsewhere in the meantime.
              if (standsAt(localDb, copyId, locationId)) move(copyId, null);
            },
          },
        });
      },
    });
}

function PutAway({
  copy: { book, lent },
  onPress,
}: {
  copy: ShelfCopy;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("library");
  if (lent) {
    return (
      <Text
        // The cover's label says it.
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.borrower, lent.late && styles.late]}
      >
        {t("shelves.hasIt", { name: lent.to })}
      </Text>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("shelves.putAwayNamed", { title: book.title })}
      onPress={onPress}
      style={({ pressed }) => [styles.putAway, pressed && styles.pressed]}
    >
      <Text style={styles.putAwayLabel}>{t("shelves.putAway")}</Text>
    </Pressable>
  );
}

/** What kind of file a book without a copy is; its cover's label says it too. */
function Formats({ book }: { book: SpineBook }) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  return (
    <View style={styles.formats}>
      {book.ebook && (
        <FormatSymbol format="ebook" size={16} color={colors.inkMuted} />
      )}
      {book.audiobook && (
        <FormatSymbol format="audiobook" size={16} color={colors.inkMuted} />
      )}
    </View>
  );
}

/** What stands above the books while the household has no places. */
function NoPlaces() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("library");
  const reachable = useServerReachable();
  return (
    <View style={[styles.noPlaces, card]}>
      <Text style={styles.noPlacesTitle} accessibilityRole="header">
        {t("shelves.tellWhere")}
      </Text>
      <PrimaryButton
        label={t("shelves.addPlace")}
        disabled={!reachable}
        onPress={() => router.push("/location")}
      />
      {!reachable && <NeedsServerHint />}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    head: { paddingTop: 8, paddingBottom: 8, gap: 16 },
    room: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 48,
      paddingHorizontal: pageMargin,
    },
    pressed: { opacity: 0.7 },
    roomName: {
      ...titleFont,
      flex: 1,
      fontSize: 22,
      lineHeight: 28,
      color: colors.ink,
    },
    putAway: { minHeight: 44, justifyContent: "center" },
    putAwayLabel: { fontSize: 13, fontWeight: "600", color: colors.accent },
    borrower: {
      paddingTop: 8,
      paddingRight: 8,
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
    },
    late: { color: colors.danger },
    formats: { flexDirection: "row", gap: 6, paddingTop: 8 },
    noPlaces: {
      marginHorizontal: pageMargin,
      padding: 20,
      gap: 12,
    },
    noPlacesTitle: {
      ...titleFont,
      fontSize: 22,
      lineHeight: 28,
      color: colors.ink,
      textAlign: "center",
    },
  }),
);
