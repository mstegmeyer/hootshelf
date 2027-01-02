import { daysBetween } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { houseFaces } from "../../data/people.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { Faces } from "../people/faces.tsx";
import { useSession } from "../session/session.ts";
import { titleFont } from "../shell/title-font.ts";

/** The others in the household and what each did last. */
export function InTheHouse() {
  const styles = useThemed(themedStyles);
  const { t, i18n } = useTranslation(["today", "phone-people"]);
  const format = useFormat();
  const today = useToday();
  const userId = useSession().user?.id ?? "";
  const people = useLocalData((db) => houseFaces(db, userId));
  if (people.length === 0) return null;
  const news = people
    .flatMap(({ latest }) => latest ?? [])
    .sort((a, b) => b.day.localeCompare(a.day));

  const when = (day: string) =>
    daysBetween(day, today) < 7
      ? t("house.onWeekday", {
          day: new Intl.DateTimeFormat(i18n.language, {
            weekday: "long",
            timeZone: "UTC",
          }).format(new Date(day)),
        })
      : t("house.onDate", { day: format.shortDay(day, today) });

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("phone-people:house")}
      </Text>
      <Faces people={people} />
      {news.map((event) => (
        <Text key={event.user.id} style={styles.line}>
          {t(
            event.kind === "added" && event.bookCount > 1
              ? "house.addedMany"
              : `house.${event.kind}`,
            {
              name: event.user.name,
              title: event.book.title,
              count: event.bookCount,
              when: when(event.day),
            },
          )}
        </Text>
      ))}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    section: { gap: 10 },
    title: { ...titleFont, fontSize: 20, lineHeight: 26, color: colors.ink },
    line: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
  }),
);
