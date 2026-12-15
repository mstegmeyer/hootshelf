import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../theme.ts";

/** A lookup that found nothing, with what to do instead. */
export function Problem({
  text,
  children,
}: {
  text: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.problem}>
      <Text style={styles.text} accessibilityRole="alert">
        {text}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  problem: { gap: 12 },
  text: { fontSize: 14, lineHeight: 20, color: colors.ink },
});
