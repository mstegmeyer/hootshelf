import { formatPath, spineSize } from "@hootshelf/core";
import { router } from "expo-router";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from "react-native";
import type { listChecks } from "../../data/shelf-check.ts";
import type { Room, Shelf, ShelfCopy } from "../../data/shelves.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { pageMargin } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import type { Finger } from "./lifted-spine.tsx";
import { PlaceName } from "./place-name.tsx";
import { Plank } from "./plank.tsx";
import { standsForAllInside } from "./shelf-items.ts";
import { Spine, spineRowHeight } from "./spine.tsx";
import { spineGap, spineLayouts } from "./spine-layout.ts";
import { useSearchStart } from "./use-search-start.ts";

type Check = ReturnType<typeof listChecks>[number];

/** A shelf: its name, the way to check it, and its books side by side. */
export function ShelfRow({
  room,
  shelf,
  check,
  search,
  shownBook,
  renaming,
  onRenamed,
  onMenu,
  onMove,
  lift,
}: {
  room: Room;
  shelf: Shelf;
  /** Its open check. */
  check: Check | undefined;
  search: string;
  /** The book whose page shows beside the shelves. */
  shownBook: string | null;
  /** Whether its name is a field. */
  renaming: boolean;
  onRenamed: () => void;
  onMenu: (title: string) => void;
  onMove: (copy: ShelfCopy) => void;
  lift: {
    /** The copy that is being carried, of whichever shelf. */
    lifted: string | null;
    /** Whether it is over this shelf. */
    target: boolean;
    keep: Ref<ViewInstance>;
    take: (copy: ShelfCopy, finger: Finger) => void;
    rowGone: (copyId: string) => void;
  };
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["library", "shelf-check", "locations"]);
  const row = useSearchStart<ShelfCopy>(search);
  const { copies, locationId, loose } = shelf;
  const layouts = spineLayouts(
    copies.map(({ book }) => spineSize(book).width),
    pageMargin,
  );
  const forAllInside = standsForAllInside(shelf, check);
  const looseName = forAllInside
    ? room.name
    : t(room.hasPlaces ? "shelves.lyingAbout" : "shelves.allOfIt");
  const name = loose ? looseName : formatPath(shelf.path);
  const spokenName = loose && !forAllInside ? `${room.name}, ${name}` : name;
  const count = forAllInside ? null : t("books", { count: copies.length });
  // Such a check is about the whole room, whatever this row is called.
  const checksRoom = loose && shelf.hasPlaces && check?.inside === true;

  return (
    <View
      ref={lift.keep}
      collapsable={false}
      style={[styles.shelf, lift.target && styles.target]}
    >
      <View style={styles.cap}>
        {/* As high as the button, also with large text: a screen reader reads
          first what begins higher up. */}
        {renaming ? (
          <PlaceName
            locationId={locationId}
            name={shelf.name}
            onDone={onRenamed}
          />
        ) : (
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={count ? `${spokenName}, ${count}` : spokenName}
            style={styles.title}
          >
            <Text style={styles.name}>
              {name}
              {count && <Text style={styles.count}>{`  ${count}`}</Text>}
            </Text>
          </View>
        )}
        <CheckButton
          locationId={locationId}
          name={checksRoom ? room.name : spokenName}
          check={check}
        />
        {/* The row of what lies about offers only to move it all. */}
        {(!loose || copies.length > 0) && (
          <MoreButton
            label={t("locations:menu", { name: spokenName })}
            onPress={() => onMenu(spokenName)}
          />
        )}
      </View>
      {copies.length === 0 ? (
        !forAllInside && (
          <Text style={styles.empty}>{t("shelves.nothingHere")}</Text>
        )
      ) : (
        <FlatList
          ref={row}
          horizontal
          data={copies}
          extraData={{ shownBook, onMove, lifted: lift.lifted }}
          scrollEnabled={lift.lifted === null}
          keyExtractor={(copy) => copy.copyId}
          renderItem={({ item }) => (
            <View style={styles.spine}>
              <Spine
                copy={item}
                shown={item.book.id === shownBook}
                onMove={() => onMove(item)}
                lifted={lift.lifted === item.copyId}
                onLift={(finger) => lift.take(item, finger)}
                onGone={() => lift.rowGone(item.copyId)}
              />
            </View>
          )}
          getItemLayout={(_copies, index) =>
            layouts[index] ?? { length: 0, offset: 0, index }
          }
          initialNumToRender={14}
          // One screen on either side. The default keeps ten, and that for
          // every shelf of the page.
          windowSize={3}
          showsHorizontalScrollIndicator={false}
          style={styles.row}
          contentContainerStyle={styles.spines}
        />
      )}
      <Plank />
    </View>
  );
}

/** Starts the check of a shelf, or goes on with the one that is open. */
function CheckButton({
  locationId,
  name,
  check,
}: {
  locationId: string;
  name: string;
  check: Check | undefined;
}) {
  const { t } = useTranslation(["library", "shelf-check"]);
  if (!check) {
    return (
      <RowButton
        label={t("shelves.check")}
        accessibilityLabel={t("shelves.checkNamed", { name })}
        icon={<PlatformSymbol name="barcode.viewfinder" size={18} />}
        onPress={() =>
          router.push({
            pathname: "/start-check",
            // Only this shelf, as its number of books says.
            params: { id: locationId, inside: "no" },
          })
        }
      />
    );
  }
  const progress = t("shelf-check:progress", check);
  return (
    <RowButton
      label={check.total > 0 ? progress : t("shelf-check:continue")}
      accessibilityLabel={t("shelves.continueNamed", { name, progress })}
      onPress={() =>
        router.push({ pathname: "/shelf-check", params: { id: locationId } })
      }
    />
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    shelf: { paddingBottom: 24 },
    target: { backgroundColor: colors.accentTint },
    cap: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      minHeight: 44,
      paddingHorizontal: pageMargin,
      columnGap: 12,
    },
    // With large text the button goes below the name instead of squeezing it.
    title: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: "55%",
      alignSelf: "stretch",
      minHeight: 44,
      justifyContent: "center",
    },
    name: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "700",
      color: colors.ink,
    },
    count: { fontSize: 15, fontWeight: "400", color: colors.inkMuted },
    empty: {
      paddingVertical: 20,
      paddingHorizontal: pageMargin,
      fontSize: 15,
      lineHeight: 22,
      color: colors.inkMuted,
    },
    row: { height: spineRowHeight },
    spines: { paddingHorizontal: pageMargin },
    spine: { paddingRight: spineGap },
  }),
);
