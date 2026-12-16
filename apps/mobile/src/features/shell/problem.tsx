import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

/** A lookup that found nothing, with what to do instead. */
export function Problem({
  text,
  children,
}: {
  text: string;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.problem}>
      <Text style={styles.text} accessibilityRole="alert">
        {text}
      </Text>
      {children}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    problem: { gap: 12 },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);
