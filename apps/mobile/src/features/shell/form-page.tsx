import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { sectionTitleStyle } from "../books/section.tsx";
import { useAboveKeyboard } from "./above-keyboard.ts";
import { AlertText } from "./announce.tsx";
import { readableColumn } from "./layout.ts";
import { PageScroll } from "./page-scroll.tsx";

/** A pushed page of cards with text fields, which stay above the keyboard. */
export function FormPage({ children }: { children: ReactNode }) {
  const styles = useThemed(themedStyles);
  const aboveKeyboard = useAboveKeyboard();
  return (
    <PageScroll
      {...aboveKeyboard}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </PageScroll>
  );
}

export function FormCard({
  title,
  intro,
  children,
}: {
  title?: string;
  intro?: string;
  children: ReactNode;
}) {
  const sectionTitle = useThemed(sectionTitleStyle);
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        {title && (
          <Text style={sectionTitle} accessibilityRole="header">
            {title}
          </Text>
        )}
        {intro && <Text style={styles.intro}>{intro}</Text>}
      </View>
      {children}
    </View>
  );
}

export function Saved({ text }: { text: string }) {
  const styles = useThemed(themedStyles);
  return <AlertText style={styles.saved}>{text}</AlertText>;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 16 },
    card: {
      gap: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    heading: { gap: 4 },
    intro: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    saved: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);
