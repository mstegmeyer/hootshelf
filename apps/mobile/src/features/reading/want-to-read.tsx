import { router } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { moveWanted } from "../../data/queue.ts";
import { listWanted, type ReadingItem } from "../../data/reading.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { heldBook } from "../books/removal.ts";
import { Section } from "../books/section.tsx";
import { useSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import { MoreButton } from "../shell/more-button.tsx";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { ReorderList, type RowMoves } from "../shell/reorder-list.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useHeld } from "../sync/held.ts";
import { useSyncState } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { useWishlistLink } from "../wishlist/queries.ts";
import { useIsCleared } from "./clear-status.ts";
import { openBook } from "./open-book.ts";

// The screen's margin and the web's grid: columns at least as wide as a
// cover, with the space between them.
const margin = 16;
const gap = 16;
const minCoverWidth = 92;
/** Of a wanted book at the ordinary text size: a cover, or three lines. */
const rowHeight = 76;

function useColumns() {
  const width = usePaneWidth() - 2 * margin;
  const columns = Math.max(
    1,
    Math.floor((width + gap) / (minCoverWidth + gap)),
  );
  return { columns, coverWidth: (width - gap * (columns - 1)) / columns };
}

function CoverGrid({ items }: { items: ReadingItem[] }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "sync"]);
  const { coverWidth } = useColumns();
  const waiting = useWaitingIds();
  return (
    <View style={styles.grid}>
      {items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={[
            item.book.title,
            item.borrowedFrom && !item.inLibrary
              ? t("want.borrowed")
              : item.book.authors.join(", "),
            waiting.readings.has(item.id) && t("sync:waitingMark"),
          ]
            .filter(Boolean)
            .join(", ")}
          onPress={() => openBook(item.book.id)}
          style={({ pressed }) => [
            { width: Math.floor(coverWidth * 100) / 100 },
            pressed && styles.pressed,
          ]}
        >
          <BookCover
            id={item.book.id}
            title={item.book.title}
            authors={item.book.authors}
            thumbnailUrl={item.book.thumbnailUrl}
            size="grid"
            width={Math.floor(coverWidth * 100) / 100}
          >
            {waiting.readings.has(item.id) && <WaitingMark iconOnly />}
          </BookCover>
          <Text style={styles.title} numberOfLines={2}>
            {item.book.title}
          </Text>
          <Text style={styles.author} numberOfLines={1}>
            {item.borrowedFrom && !item.inLibrary
              ? t("want.borrowed")
              : item.book.authors.join(", ")}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const keyOf = (item: ReadingItem) => item.book.id;

/** The books as rows, put into the person's order by their handles. */
function WantedRows({ items }: { items: ReadingItem[] }) {
  const { fontScale } = useWindowDimensions();
  const waiting = useWaitingIds().readings;
  const { wantOrder } = useSyncState();
  return (
    <ReorderList
      items={items}
      keyOf={keyOf}
      rowHeight={Math.ceil(rowHeight * Math.max(1, fontScale))}
      movable={wantOrder}
      onMoved={({ book }, beside) =>
        saveChange((db, actor) =>
          moveWanted(db, actor, { bookId: book.id, beside }),
        )
      }
      renderRow={(item, handle, moves) => (
        <WantedRow
          item={item}
          handle={handle}
          moves={moves}
          waiting={waiting.has(item.id)}
        />
      )}
    />
  );
}

function WantedRow({
  item,
  handle,
  moves,
  waiting,
}: {
  item: ReadingItem;
  handle: ReactNode;
  moves: RowMoves;
  waiting: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "sync", "common"]);
  const { book } = item;
  const about =
    item.borrowedFrom && !item.inLibrary
      ? t("want.borrowed")
      : book.authors.join(", ");
  const label = t("want.menu", { title: book.title });
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[
          book.title,
          about,
          waiting && t("sync:waitingMark"),
        ]
          .filter(Boolean)
          .join(", ")}
        {...moves.accessibility}
        onPress={() => openBook(book.id)}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
      >
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          thumbnailUrl={book.thumbnailUrl}
          size="small"
          width={40}
        >
          {waiting && <WaitingMark iconOnly />}
        </BookCover>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {book.title}
          </Text>
          {about !== "" && (
            <Text style={styles.author} numberOfLines={1}>
              {about}
            </Text>
          )}
        </View>
      </Pressable>
      {moves.menu.length > 0 && (
        <MoreButton
          label={label}
          onPress={() =>
            showActionMenu({
              title: book.title,
              actions: moves.menu,
              cancel: t("common:form.cancel"),
            })
          }
        />
      )}
      {handle}
    </View>
  );
}

/** The total still counts what is cleared or removed but can be brought back. */
function useWanted(reach: "within" | "wishlist") {
  const userId = useSession().user?.id ?? "";
  const { items, total } = useLocalData((db) => listWanted(db, userId, reach));
  const isCleared = useIsCleared();
  const { has } = useHeld();
  // Gone from the library, a book is within reach only if it is borrowed.
  const isLeavingReach = ({ book, borrowedFrom }: ReadingItem) =>
    reach === "within" && !borrowedFrom && has(heldBook(book.id));
  return {
    items: items.filter(
      (item) =>
        !isCleared({ id: item.id, status: "want" }) && !isLeavingReach(item),
    ),
    total,
  };
}

/** The first row of the books on the list that are within reach. */
export function UpNext() {
  const { t } = useTranslation("reading");
  const { items } = useWanted("within");
  const { columns } = useColumns();
  if (items.length === 0) return null;
  return (
    <Section title={t("upNext")}>
      <CoverGrid items={items.slice(0, columns)} />
    </Section>
  );
}

/**
 * Books on the list within reach (owned or borrowed), all of them and in the
 * person's order, or the wishlist.
 */
export function WantSection({ reach }: { reach: "within" | "wishlist" }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const { items, total } = useWanted(reach);
  const { columns } = useColumns();
  const [expanded, setExpanded] = useState(false);
  const key = reach === "within" ? "want" : "wishlist";
  const { t: tWishlist } = useTranslation("wishlist");
  const colors = useColors();
  const { wishlistSharing } = useSyncState();
  const { data: link } = useWishlistLink({
    enabled: reach === "wishlist" && total === 0,
  });
  // An empty list is still shared while a link to it is on.
  const shareButton = reach === "wishlist" &&
    wishlistSharing &&
    (total > 0 || link?.token) && (
      <Pressable
        accessibilityRole="button"
        // Or VoiceOver puts the symbol's own name in front.
        accessibilityLabel={tWishlist("share")}
        onPress={() => router.push("/share-wishlist")}
        style={({ pressed }) => [styles.share, pressed && styles.pressed]}
      >
        <PlatformSymbol
          name="square.and.arrow.up"
          size={16}
          color={colors.accent}
          contain
        />
        <Text style={styles.toggleText}>{tWishlist("share")}</Text>
      </Pressable>
    );
  const count = (
    <View style={styles.aside}>
      <Text style={styles.total}>{t(`${key}.total`, { count: total })}</Text>
      {reach === "wishlist" && total > columns && (
        <>
          <Text style={styles.total}>·</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setExpanded(!expanded)}
            style={styles.toggle}
          >
            <Text style={styles.toggleText}>
              {expanded ? t("showLess") : t("showAll")}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );

  return (
    <Section title={t(`${key}.title`)} aside={shareButton || count}>
      {shareButton && count}
      {items.length === 0 ? (
        <Text style={styles.empty}>{t(`${key}.empty`)}</Text>
      ) : reach === "within" ? (
        <WantedRows items={items} />
      ) : (
        <CoverGrid items={expanded ? items : items.slice(0, columns)} />
      )}
    </Section>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "flex-start",
      columnGap: gap,
      rowGap: 20,
    },
    pressed: { opacity: 0.7 },
    title: {
      marginTop: 8,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    author: { fontSize: 12, lineHeight: 18, color: colors.inkMuted },
    row: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowMain: {
      flex: 1,
      alignSelf: "stretch",
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    rowText: { flex: 1 },
    rowTitle: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    total: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    aside: { flexDirection: "row", alignItems: "center", gap: 6 },
    toggle: { minHeight: 44, justifyContent: "center" },
    share: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    toggleText: { fontSize: 14, fontWeight: "600", color: colors.accent },
    empty: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);
