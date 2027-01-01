import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { corners } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { openFind } from "../find/open-find.ts";
import { useCard } from "../shell/card.ts";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { titleFont } from "../shell/title-font.ts";
import type { useWishlist } from "./own-wishlist.tsx";
import { previewCards } from "./preview-cards.ts";

/**
 * The page behind the link, from the phone's copy. Marks are never asked for:
 * the owner must not learn what is taken.
 */
export function WishlistPreview({
  items,
  name,
  closed,
}: {
  items: ReturnType<typeof useWishlist>["items"];
  name: string;
  closed: boolean;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("wishlist");

  if (items.length === 0) {
    return (
      <SecondaryButton
        label={t("preview.find")}
        onPress={() => {
          router.back();
          openFind();
        }}
      />
    );
  }
  return (
    <View style={styles.preview}>
      {closed && <Text style={styles.closed}>{t("preview.closed")}</Text>}
      <View style={[styles.cards, closed && styles.grey]}>
        <Text style={styles.heading} accessibilityRole="header">
          {t("heading", { name })}
        </Text>
        {previewCards(items).map((book) => (
          <View key={book.id} style={[card, styles.card]}>
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              thumbnailUrl={book.thumbnailUrl}
              size="small"
              width={48}
            />
            <View style={styles.text}>
              <Text style={styles.title}>{book.title}</Text>
              <Text style={styles.authors}>{book.authors.join(", ")}</Text>
              {/* A picture of the visitor's button, not one. */}
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.take}
              >
                <Text style={styles.takeText}>{t("mark.take")}</Text>
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    preview: { gap: 10 },
    closed: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    cards: { gap: 10 },
    grey: { opacity: 0.4 },
    heading: {
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    card: { flexDirection: "row", gap: 14, padding: 14 },
    text: { flex: 1, alignItems: "flex-start", gap: 2 },
    title: {
      ...titleFont,
      fontSize: 17,
      lineHeight: 22,
      color: colors.ink,
    },
    authors: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    take: {
      marginTop: 6,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: corners.button,
      backgroundColor: colors.accent,
    },
    takeText: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.onAccent,
    },
  }),
);
