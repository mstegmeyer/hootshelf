import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";

const ratings = [1, 2, 3, 4, 5] as const;

/** A rating as filled and empty stars, read aloud as "N of 5 stars". */
export function Stars({
  rating,
  size = 16,
}: {
  rating: number;
  size?: number;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  return (
    <Text
      accessibilityRole="image"
      accessibilityLabel={t("review.stars", { rating })}
      style={[styles.stars, { fontSize: size, lineHeight: size + 6 }]}
    >
      {ratings.map((n) => (n <= rating ? "★" : "☆")).join("")}
    </Text>
  );
}

/** Five stars to tap; tapping the chosen one again clears the rating. */
export function StarPicker({
  rating,
  disabled = false,
  onChange,
}: {
  rating: number | null;
  disabled?: boolean;
  onChange: (rating: number | null) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("review.rating")}
      style={[styles.picker, disabled && styles.disabled]}
    >
      {ratings.map((n) => {
        const chosen = n === rating;
        return (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={t("review.stars", { rating: n })}
            accessibilityState={{ checked: chosen, disabled }}
            disabled={disabled}
            hitSlop={4}
            onPress={() => onChange(chosen ? null : n)}
          >
            <Text style={styles.pick}>
              {rating !== null && n <= rating ? "★" : "☆"}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    stars: { color: colors.accent },
    picker: { flexDirection: "row", gap: 6 },
    disabled: { opacity: 0.5 },
    pick: { fontSize: 30, lineHeight: 36, color: colors.accent },
  }),
);
