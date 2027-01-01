import { FlashList, type FlashListRef } from "@shopify/flash-list";
import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { listChecks } from "../../data/shelf-check.ts";
import {
  listShelves,
  type ShelfCopy,
  type SpineBook,
} from "../../data/shelves.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { usePageEnd } from "../player/mini-player.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useCoveredHeight } from "../shell/above-keyboard.ts";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { useChosenBook } from "../shell/chosen-book.ts";
import { pageMargin } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { useIsBeside } from "../shell/pane-width.tsx";
import { titleFont } from "../shell/title-font.ts";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { heldDeletions } from "../sync/held.ts";
import { usePullToRefresh, useServerReachable } from "../sync/refresh.ts";
import { CoverStand, StandingCover } from "./cover-stand.tsx";
import { useLibraryQuery } from "./library-query.ts";
import {
  shelfShown,
  toggleRoom,
  useAskedShelf,
  useFoldedRooms,
} from "./library-view.ts";
import { LibraryViewSwitch } from "./library-view-switch.tsx";
import { useLift } from "./lifted-spine.tsx";
import { AddPlace, PlaceName } from "./place-name.tsx";
import { type ShelfItem, shelfItems } from "./shelf-items.ts";
import { useShelfMenus } from "./shelf-menu.ts";
import { ShelfRow } from "./shelf-row.tsx";
import { useMoveCopies } from "./use-move-copies.ts";

const shelfKinds = ["book:", "copy:", "file:", "place:"];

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
  const [renaming, setRenaming] = useState<string | null>(null);
  const menus = useShelfMenus(setRenaming);
  const move = useMoveShelved();
  const moveCopies = useMoveCopies();
  const { t } = useTranslation(["library", "places"]);
  const list = useRef<FlashListRef<ShelfItem>>(null);
  const { refreshing, onRefresh } = usePullToRefresh();
  const lift = useLift({
    rooms: shelves.rooms,
    list,
    covered: usePageEnd().covered,
    onDrop: ({ copy: { copyId, book }, from }, to) =>
      moveCopies([{ copyId, from, to }], book.title),
    onAsk: ({ copy, from }) => move(copy, from),
  });
  const { inset, scroll } = usePageEnd(lift.onScroll);
  const covered = useCoveredHeight(lift.page.ref);

  // What a search finds shows in folded rooms too.
  const items = searching
    ? shelfItems(shelves, noFolds, [])
    : shelfItems(
        shelves,
        folded,
        checks.map(({ locationId }) => locationId),
        true,
      );
  const withoutPlaces = !searching && shelves.rooms.length === 0;

  const asked = useAskedShelf();
  useEffect(() => {
    if (asked === null) return;
    const room = shelves.rooms.find((each) =>
      each.shelves.some(({ locationId }) => locationId === asked),
    );
    if (room && folded.has(room.locationId)) {
      toggleRoom(room.locationId);
      return;
    }
    const index = items.findIndex(
      (item) =>
        (item.type === "shelf" && item.shelf.locationId === asked) ||
        (item.type === "room" && item.room.locationId === asked),
    );
    if (index >= 0) list.current?.scrollToIndex({ index, animated: false });
    shelfShown();
  });

  return (
    <View
      {...lift.page}
      collapsable={false}
      style={[styles.page, { marginBottom: covered }]}
    >
      <FlashList
        {...scroll}
        {...lift.list}
        ref={list}
        data={items}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        extraData={{
          checks,
          shownBook,
          search,
          renaming,
          lifted: lift.lifted,
          target: lift.target,
        }}
        scrollEnabled={lift.lifted === null}
        renderItem={({ item }) => {
          switch (item.type) {
            case "room":
              return (
                <RoomHeading
                  name={item.room.name}
                  open={item.open}
                  onFold={
                    searching
                      ? undefined
                      : () => toggleRoom(item.room.locationId)
                  }
                  field={
                    renaming === item.room.locationId && (
                      <PlaceName
                        locationId={item.room.locationId}
                        name={item.room.name}
                        onDone={() => setRenaming(null)}
                      />
                    )
                  }
                  onMenu={() => menus.room(item.room)}
                />
              );
            case "shelf":
              return (
                <ShelfRow
                  // Otherwise a row that the list uses again for another shelf
                  // would stay scrolled as far as the one before.
                  key={item.shelf.locationId}
                  room={item.room}
                  shelf={item.shelf}
                  check={checks.find(
                    (check) => check.locationId === item.shelf.locationId,
                  )}
                  search={search}
                  shownBook={shownBook}
                  renaming={
                    !item.shelf.loose && renaming === item.shelf.locationId
                  }
                  onRenamed={() => setRenaming(null)}
                  onMenu={(title) => menus.shelf(item.shelf, title)}
                  onMove={(copy) => move(copy, item.shelf.locationId)}
                  lift={{
                    lifted: lift.lifted?.copy.copyId ?? null,
                    target: lift.target === item.shelf.locationId,
                    keep: lift.keep(item.shelf.locationId),
                    take: (copy, finger) =>
                      lift.take({ copy, from: item.shelf.locationId }, finger),
                    rowGone: lift.rowGone,
                  }}
                />
              );
            case "addShelf":
              return (
                <AddPlace
                  // A row that is used again would keep what was typed.
                  key={item.key}
                  label={t("places:addShelf")}
                  parentId={item.room.locationId}
                />
              );
            case "addRoom":
              return (
                <View style={styles.addRoom}>
                  <AddPlace
                    label={t("places:addRoom")}
                    parentId={shelves.homeId}
                  />
                  <NeedsServer style={styles.beforeStands} />
                </View>
              );
            case "stand":
              return <StandHeading item={item} searching={searching} />;
            case "withoutPlace":
              return (
                <CoverStand
                  items={item.copies}
                  search={search}
                  keyOf={(copy) => copy.copyId}
                  renderItem={(copy) => (
                    <StandingCover book={copy.book} lent={copy.lent}>
                      <PutAway copy={copy} onPress={() => move(copy, null)} />
                    </StandingCover>
                  )}
                />
              );
            case "onDevices":
              return (
                <CoverStand
                  items={item.books}
                  search={search}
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
            {withoutPlaces && <NoPlaces />}
          </View>
        }
        ListEmptyComponent={searching ? nothingFound : emptyLibrary}
        contentInsetAdjustmentBehavior="automatic"
        // Folding a room must not move the page to wherever its first row is now.
        maintainVisibleContentPosition={{ disabled: true }}
        contentContainerStyle={{ paddingBottom: 24 + inset }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        // Or the keyboard would cover a field near the end of the page.
        automaticallyAdjustKeyboardInsets
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            // On Android it takes a drag down for itself, whoever holds the touch.
            enabled={lift.lifted === null}
          />
        }
      />
      {lift.above}
    </View>
  );
}

/** The heading of a room, which folds what is below it. */
function RoomHeading({
  name,
  open,
  onFold,
  field,
  onMenu,
}: {
  name: string;
  open: boolean;
  /** Not while searching, when every room with a match is open. */
  onFold: (() => void) | undefined;
  /** Its name as a field, while it is renamed. */
  field?: ReactNode;
  /** Not for the headings that are no room. */
  onMenu?: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("locations");
  if (field) return <View style={styles.room}>{field}</View>;
  return (
    <View style={styles.room}>
      <Pressable
        accessibilityRole={onFold ? "button" : "header"}
        accessibilityState={onFold && { expanded: open }}
        disabled={!onFold}
        onPress={onFold}
        style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
      >
        <Text style={styles.roomName}>{name}</Text>
        {onFold && <Chevron direction={open ? "down" : "right"} />}
      </Pressable>
      {onMenu && <MoreButton label={t("menu", { name })} onPress={onMenu} />}
    </View>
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

/** Asks where a copy goes and puts it there. */
function useMoveShelved() {
  const { t } = useTranslation(["places", "library", "shelf-check"]);
  const pick = usePickSheet();
  const moveCopies = useMoveCopies();

  return ({ copyId, book }: ShelfCopy, from: string | null) =>
    pick({
      kind: "place",
      title: from === null ? t("shelf-check:where") : t("moveTo"),
      subtitle: book.title,
      value: from,
      noneLabel: from === null ? undefined : t("library:shelves.withoutPlace"),
      allowNew: true,
      onPick: (to) => moveCopies([{ copyId, from, to }], book.title),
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
  const { t } = useTranslation(["library", "places"]);
  return (
    <View style={[styles.noPlaces, card]}>
      <Text style={styles.noPlacesTitle} accessibilityRole="header">
        {t("shelves.tellWhere")}
      </Text>
      <AddPlace label={t("places:addRoom")} parentId={null} />
      <NeedsServer />
    </View>
  );
}

/** Why the fields and menus that change places are dimmed. */
function NeedsServer({ style }: { style?: ViewStyle }) {
  const styles = useThemed(themedStyles);
  return useServerReachable() ? null : (
    <View style={[styles.needsServer, style]}>
      <NeedsServerHint />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    page: { flex: 1 },
    head: { paddingTop: 8, paddingBottom: 8, gap: 16 },
    room: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 48,
      paddingHorizontal: pageMargin,
    },
    fold: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 48,
    },
    addRoom: { paddingTop: 16 },
    needsServer: { paddingHorizontal: pageMargin },
    // Clear of the heading of the books that stand nowhere.
    beforeStands: { paddingBottom: 16 },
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
