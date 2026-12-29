import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themed, useThemed } from "../../use-colors.ts";
import { largeTextScale, readableColumn } from "../shell/layout.ts";
import { useCardSides } from "../shell/side-space.tsx";

/** A card's parts, for a screen to lay out. */
export type CardParts = {
  heading?: ReactNode;
  body: ReactNode;
  /** The button that takes the book, with what stands in its way. */
  submit: ReactNode;
  /** The other actions. */
  actions: ReactNode;
};

/** The parts one below the other, where the whole card scrolls. */
export const stackedCard = ({ heading, body, submit, actions }: CardParts) => (
  <>
    {heading}
    {body}
    {submit}
    {actions}
  </>
);

/** The parts in the scanner's sheet. */
export const scannerCard = ({ heading, body, submit, actions }: CardParts) => (
  <ScannerSheet heading={heading} footer={submit} actions={actions}>
    {body}
  </ScannerSheet>
);

function useKeyboardUp() {
  const [isUp, setIsUp] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    // Android tells only afterwards.
    const isIos = process.env.EXPO_OS === "ios";
    const shown = Keyboard.addListener(
      isIos ? "keyboardWillShow" : "keyboardDidShow",
      () => setIsUp(true),
    );
    const hidden = Keyboard.addListener(
      isIos ? "keyboardWillHide" : "keyboardDidHide",
      () => setIsUp(false),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return isUp;
}

/**
 * The sheet under the camera. Its footer stays in place while the rest
 * scrolls, so that the keyboard never hides the button that takes the book.
 */
export function ScannerSheet({
  heading,
  children,
  footer,
  actions,
}: {
  /** Stays in place above what scrolls. */
  heading?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  /** Under the footer, and hidden while the keyboard takes the room. */
  actions?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("scan");
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const keyboardUp = useKeyboardUp();
  const cardSides = useCardSides(20);
  // Large text leaves no room to scroll between a fixed heading and the footer.
  const fixedHeading = fontScale <= largeTextScale;

  return (
    <View
      style={[
        styles.sheet,
        { paddingBottom: keyboardUp ? 12 : Math.max(insets.bottom, 20) },
        cardSides,
      ]}
      accessibilityLabel={t("title")}
    >
      {fixedHeading && heading}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        // iOS scrolls to a focused field without its border.
        contentInset={{ bottom: 2 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {!fixedHeading && heading}
        {children}
      </ScrollView>
      <View style={styles.footer}>
        {footer}
        {!keyboardUp && actions}
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    sheet: {
      ...readableColumn,
      maxHeight: "75%",
      flexShrink: 1,
      gap: 14,
      paddingTop: 20,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      backgroundColor: colors.surface,
    },
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { gap: 14 },
    footer: {
      gap: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
  }),
);
