import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { lightColors } from "../../theme.ts";
import type { BookStatus } from "../reading/book-reading.tsx";
import { statusIcons } from "../reading/status-icons.ts";
import { Chevron } from "../shell/chevron.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";

const white = lightColors.white;

/** The status in the book's head; a press lists the statuses. */
export function StatusPill({ status }: { status: BookStatus }) {
  const { t } = useTranslation(["reading", "books"]);
  const name = status.status
    ? t(`statuses.${status.status}`)
    : t("book.notSet");
  return (
    <Pressable
      ref={status.pill}
      accessibilityRole="button"
      accessibilityLabel={t("books:head.status", { status: name })}
      accessibilityState={{ disabled: status.isBookHeld }}
      disabled={status.isBookHeld}
      onPress={status.openStatuses}
      style={({ pressed }) => [pill.box, pressed && pill.pressed]}
    >
      {status.status && (
        <PlatformSymbol
          name={statusIcons[status.status]}
          size={18}
          color={white}
        />
      )}
      <Text style={pill.text}>{name}</Text>
      <View>
        <Chevron direction="down" color={white} />
      </View>
    </Pressable>
  );
}

/** The look of the pills on a book's room. */
export const pill = StyleSheet.create({
  box: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 22,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
  },
  text: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: white,
  },
  pressed: { opacity: 0.7 },
});
