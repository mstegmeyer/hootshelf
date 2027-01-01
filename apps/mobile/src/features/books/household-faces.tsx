import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { householdReading } from "../../data/reading.ts";
import { lightColors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { coverColor } from "./cover-place.ts";

const shownFaces = 4;

/** Who at home knows the book: a ring while reading, the stars given. */
export function HouseholdFaces({
  bookId,
  onPress,
}: {
  bookId: string;
  onPress: () => void;
}) {
  const { t } = useTranslation(["reading", "books"]);
  const userId = useSession().user?.id ?? "";
  const members =
    useLocalData((db) => householdReading(db, userId, bookId))?.items ?? [];
  if (members.length === 0) return null;

  const spoken = members
    .map((member) =>
      member.rating !== null
        ? t("books:head.stars", {
            name: member.user.name,
            rating: member.rating,
          })
        : `${member.user.name}, ${t(`statuses.${member.status}`)}`,
    )
    .join("; ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("books:head.faces")}: ${spoken}`}
      onPress={onPress}
      style={({ pressed }) => [styles.faces, pressed && styles.pressed]}
    >
      {members.slice(0, shownFaces).map(({ user, status, rating }) => (
        <View key={user.id} style={styles.face}>
          <View
            style={[
              styles.circle,
              { backgroundColor: coverColor(user.id) },
              status === "reading" && styles.ring,
            ]}
          >
            <Text style={styles.initial} maxFontSizeMultiplier={1.4}>
              {user.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          {rating !== null && <Text style={styles.stars}>{rating} ★</Text>}
        </View>
      ))}
      {members.length > shownFaces && (
        <Text style={styles.more}>+{members.length - shownFaces}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  faces: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 10,
    minHeight: 44,
  },
  face: { alignItems: "center", gap: 2 },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  ring: { borderColor: lightColors.white },
  initial: { fontSize: 15, fontWeight: "600", color: lightColors.white },
  stars: { fontSize: 13, lineHeight: 16, color: lightColors.white },
  more: {
    fontSize: 15,
    lineHeight: 40,
    fontWeight: "600",
    color: lightColors.white,
  },
  pressed: { opacity: 0.7 },
});
