import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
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
      <RowButton
        role="link"
        label={t("buy.link")}
        icon={<PlatformSymbol name="arrow.up.right" size={14} />}
        onPress={() => Linking.openURL(t("buy.url", { isbn }))}
      />
      <Text style={styles.note}>{t("buy.note")}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    box: { gap: 8 },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
