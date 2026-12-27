import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { sectionTitleStyle } from "../books/section.tsx";
import { AlertText } from "./announce.tsx";
import { readableColumn } from "./layout.ts";
import { PageScroll } from "./page-scroll.tsx";

/** A pushed page of cards with text fields, which stay above the keyboard. */
export function FormPage({ children }: { children: ReactNode }) {
  const styles = useThemed(themedStyles);
  // Whenever the keyboard's frame changes, which iOS also reports as the app
  // comes back to the front, automaticallyAdjustKeyboardInsets scrolls to at
  // least 0, which is under the title bar. Not limited while the page is above
  // that; further down, the limit takes it back to its end as the keyboard
  // closes.
  const [aboveZero, setAboveZero] = useState(true);
  return (
    <PageScroll
      contentContainerStyle={styles.content}
      automaticallyAdjustKeyboardInsets
      scrollToOverflowEnabled={aboveZero}
      onScroll={(event) => setAboveZero(event.nativeEvent.contentOffset.y < 0)}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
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
