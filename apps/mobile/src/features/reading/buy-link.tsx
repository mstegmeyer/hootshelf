import { useTranslation } from "react-i18next";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useSyncState } from "../sync/refresh.ts";

/** For a book on the user's wishlist, unless the server turns it off. */
export function BuyLink({ book }: { book: BookDetail }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const { buyLink } = useSyncState();
  const isbn = book.isbns[0];
  if (!buyLink || !isbn) return null;
  return (
    <View style={styles.box}>
      <Pressable
        accessibilityRole="link"
        hitSlop={8}
        onPress={() => Linking.openURL(t("buy.url", { isbn }))}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Text style={styles.link}>{t("buy.link")}</Text>
      </Pressable>
      <Text style={styles.note}>{t("buy.note")}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    box: { gap: 2 },
    link: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.accent,
    },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    pressed: { opacity: 0.6 },
  }),
);
