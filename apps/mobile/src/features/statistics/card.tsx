import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

export function Card({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    card: {
      gap: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    title: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
  }),
);
