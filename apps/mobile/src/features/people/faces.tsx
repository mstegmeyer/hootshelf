import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { houseFaces } from "../../data/people.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { Avatar } from "./avatar.tsx";

const size = 56;

/** The others in the household, each with the book they read now. */
export function Faces({ people }: { people: ReturnType<typeof houseFaces> }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const isLargeText = useWindowDimensions().fontScale > largeTextScale;
  return (
    <View style={styles.faces}>
      {people.map(({ user, reading }) => (
        <Pressable
          key={user.id}
          accessibilityRole="button"
          accessibilityLabel={[
            user.name,
            reading && `${t("household.readingNow")}: ${reading.title}`,
          ]
            .filter(Boolean)
            .join(", ")}
          onPress={() =>
            router.push({
              pathname: "/people/members/[id]",
              params: { id: user.id },
            })
          }
          style={({ pressed }) => [
            styles.face,
            { width: isLargeText ? "50%" : "33.3%" },
            pressed && styles.pressed,
          ]}
        >
          <View>
            <Avatar person={user} size={size} />
            {reading && (
              <View style={styles.cover}>
                <BookCover
                  id={reading.id}
                  title={reading.title}
                  authors={reading.authors}
                  thumbnailUrl={reading.thumbnailUrl}
                  size="spine"
                  width={22}
                />
              </View>
            )}
          </View>
          <Text style={styles.name} numberOfLines={2}>
            {user.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    faces: { flexDirection: "row", flexWrap: "wrap", rowGap: 16 },
    face: { alignItems: "center", gap: 6, paddingHorizontal: 4 },
    pressed: { opacity: 0.7 },
    cover: { position: "absolute", right: -10, bottom: -4 },
    name: {
      fontSize: 15,
      lineHeight: 20,
      textAlign: "center",
      color: colors.ink,
    },
  }),
);
