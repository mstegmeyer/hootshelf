import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { listWanted } from "../../data/reading.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { Section } from "../books/section.tsx";
import { useIsCleared } from "../reading/clear-status.ts";
import { stillWanted } from "../reading/still-wanted.ts";
import { useSession } from "../session/session.ts";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { openFromPage } from "../shell/open-from-page.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useSyncState } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { useWishlistLink } from "./queries.ts";

// The screen's margin and the web's grid: columns at least as wide as a
// cover, with the space between them.
const margin = 16;
const gap = 16;
const minCoverWidth = 92;

/** The total still counts what is cleared but can be brought back. */
export function useWishlist() {
  const userId = useSession().user?.id ?? "";
  const { items, total } = useLocalData((db) =>
    listWanted(db, userId, "wishlist"),
  );
  return { items: stillWanted(items, useIsCleared()), total };
}

/**
 * The books one wants to read that are not at hand, and the way to share them:
 * the first row of them, or the `whole` list on its own page.
 */
export function OwnWishlist({ whole = false }: { whole?: boolean }) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation([
    "reading",
    "wishlist",
    "sync",
    "people",
    "phone-people",
  ]);
  const { items, total } = useWishlist();
  const waiting = useWaitingIds().readings;
  const width = usePaneWidth() - 2 * margin;
  const columns = Math.max(
    1,
    Math.floor((width + gap) / (minCoverWidth + gap)),
  );
  const coverWidth =
    Math.floor(((width - gap * (columns - 1)) / columns) * 100) / 100;
  const { wishlistSharing } = useSyncState();
  const { data: link } = useWishlistLink({ enabled: total === 0 });
  // An empty list is still shared while a link to it is on.
  const shareButton = wishlistSharing && (total > 0 || link?.token) && (
    <Pressable
      accessibilityRole="button"
      // Or VoiceOver puts the symbol's own name in front.
      accessibilityLabel={t("wishlist:share")}
      onPress={() => router.push("/share-wishlist")}
      style={({ pressed }) => [styles.share, pressed && styles.pressed]}
    >
      <PlatformSymbol
        name="square.and.arrow.up"
        size={16}
        color={colors.accent}
        contain
      />
      <Text style={styles.toggleText}>{t("wishlist:share")}</Text>
    </Pressable>
  );
  return (
    <Section title={t("phone-people:wishlist.title")} aside={shareButton}>
      {wishlistSharing && (
        <Text style={styles.empty}>{t("phone-people:wishlist.explain")}</Text>
      )}
      {items.length === 0 ? (
        <Text style={styles.empty}>{t("wishlist.empty")}</Text>
      ) : (
        <View style={styles.grid}>
          {(whole ? items : items.slice(0, columns)).map(({ id, book }) => {
            const authors = book.authors.join(", ");
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={[
                  book.title,
                  authors,
                  waiting.has(id) && t("sync:waitingMark"),
                ]
                  .filter(Boolean)
                  .join(", ")}
                onPress={() =>
                  whole
                    ? openFromPage("people", book.id)
                    : openBook(rootPath.people, book.id)
                }
                style={({ pressed }) => [
                  { width: coverWidth },
                  pressed && styles.pressed,
                ]}
              >
                <BookCover
                  id={book.id}
                  title={book.title}
                  authors={book.authors}
                  thumbnailUrl={book.thumbnailUrl}
                  size="grid"
                  width={coverWidth}
                >
                  {waiting.has(id) && <WaitingMark iconOnly />}
                </BookCover>
                <Text style={styles.title} numberOfLines={2}>
                  {book.title}
                </Text>
                <Text style={styles.author} numberOfLines={1}>
                  {authors}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {!whole && items.length > columns && (
        <TextButton
          label={t("people:away.showAll", { count: items.length })}
          onPress={() => router.push("/people/wishlist")}
        />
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
