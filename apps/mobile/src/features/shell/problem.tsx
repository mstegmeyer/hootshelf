import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { AlertText } from "./announce.tsx";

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
      <AlertText style={styles.text}>{text}</AlertText>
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
