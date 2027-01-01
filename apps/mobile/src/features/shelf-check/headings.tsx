import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ShelfGroup } from "../../data/shelf-check-rules.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { sectionTitleStyle } from "../books/section.tsx";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";

// Each has the ground's colour behind it, since the rows scroll under it.

/** Names a group and how many of it are open; "Here" is a row that unfolds. */
export function GroupHeading({
  group,
  count,
  action,
  unfolded = false,
  onFold,
}: {
  group: ShelfGroup;
  count: number;
  action?: { label: string; onPress: () => void };
  unfolded?: boolean;
  onFold?: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const card = useCard();
  const titleStyle = useThemed(sectionTitleStyle);
  const { t } = useTranslation("shelf-check");
  const title = count > 0 ? `${t(group)} · ${count}` : t(group);
  if (group === "here") {
    return (
      <View style={styles.hereGround}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: unfolded }}
          accessibilityLabel={title}
          onPress={onFold}
          style={({ pressed }) => [
            styles.here,
            card,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.tick}>
            <PlatformSymbol
              name="checkmark"
              size={12}
              color={colors.accent}
              contain
            />
          </View>
          <Text style={styles.hereTitle}>{title}</Text>
          <Chevron direction={unfolded ? "down" : "right"} />
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.group}>
      {/* As high as the button: a screen reader reads first what begins
        higher up. */}
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={title}
        style={styles.groupTitle}
      >
        <Text style={titleStyle}>{title}</Text>
      </View>
      {action && <TextButton {...action} />}
    </View>
  );
}

/** Names the shelf the rows under it stand on. */
export function PlaceHeading({ name }: { name: string }) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.place}>
      <Text accessibilityRole="header" style={styles.placeName}>
        {name}
      </Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    // As high with and without its button.
    group: {
      minHeight: 56,
      paddingTop: 12,
      flexDirection: "row",
      flexWrap: "wrap",
      alignContent: "center",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: 12,
      backgroundColor: colors.ground,
    },
    groupTitle: { minHeight: 44, justifyContent: "center" },
    place: {
      paddingTop: 4,
      paddingBottom: 8,
      backgroundColor: colors.ground,
    },
    placeName: {
      fontSize: 15,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
    },
    hereGround: {
      paddingTop: 16,
      paddingBottom: 8,
      backgroundColor: colors.ground,
    },
    here: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 8,
      paddingLeft: 14,
      paddingRight: 18,
    },
    pressed: { opacity: 0.6 },
    tick: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accentTint,
    },
    hereTitle: {
      flex: 1,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
  }),
);
