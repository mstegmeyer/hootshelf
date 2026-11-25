import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import {
  getMyReading,
  householdReading,
  type MyReading,
} from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { coverColor } from "../books/book-cover.tsx";
import { Section, sectionTitle } from "../books/section.tsx";
import { useSession } from "../session/session.ts";

type CurrentReading = NonNullable<MyReading["current"]>;

const percent = (page: number, pageCount: number) =>
  Math.min(100, Math.round((page / pageCount) * 100));

/** The "Your reading" card of the book page, without its actions yet. */
export function YourReading({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["reading", "library"]);
  const userId = useSession().user?.id ?? "";
  const data = useLocalData((db) => getMyReading(db, userId, book.id));
  if (!data) return null;
  const { current } = data;

  return (
    <Section title={t("book.title")}>
      <View style={styles.card}>
        <Text style={styles.strong}>
          {current
            ? t(`statuses.${current.status}`)
            : t("library:reading.none")}
        </Text>
        {current && <StatusBody book={book} current={current} />}
        <History earlier={data.earlier} />
      </View>
    </Section>
  );
}

function StatusBody({
  book,
  current,
}: {
  book: BookDetail;
  current: CurrentReading;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();

  switch (current.status) {
    case "want":
      return (
        <Text style={styles.info}>
          {t("book.wantSince", { date: format.date(current.createdAt) })}
        </Text>
      );
    case "reading":
      return (
        <>
          <PageReached page={current.page} pageCount={book.pageCount} />
          <StartDate startedOn={current.startedOn} />
        </>
      );
    case "read":
      return (
        <>
          <Text style={styles.info}>
            {current.endedOn
              ? t("book.finishedOn", { date: format.day(current.endedOn) })
              : t("book.finishedUndated")}
          </Text>
          <StartDate startedOn={current.startedOn} />
        </>
      );
    case "abandoned":
      return (
        <>
          <PageReached page={current.page} pageCount={book.pageCount} />
          {current.endedOn && (
            <Text style={styles.info}>
              {t("book.stoppedOn", { date: format.day(current.endedOn) })}
            </Text>
          )}
        </>
      );
  }
}

function StartDate({ startedOn }: { startedOn: string | null }) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  return (
    <Text style={styles.info}>
      {startedOn
        ? t("book.started", { date: format.day(startedOn) })
        : t("book.startedUndated")}
    </Text>
  );
}

export function PageReached({
  page,
  pageCount,
}: {
  page: number | null;
  pageCount: number | null;
}) {
  const { t } = useTranslation("reading");
  if (page === null) {
    return <Text style={styles.info}>{t("book.noProgress")}</Text>;
  }
  if (!pageCount) {
    return <Text style={styles.strong}>{t("page", { page })}</Text>;
  }
  const value = percent(page, pageCount);
  return (
    <View style={styles.progress}>
      <View style={styles.progressLine}>
        <Text style={styles.strong}>
          {t("pageOf", { page, total: pageCount })}
        </Text>
        <Text style={styles.percent}>{t("percent", { percent: value })}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.bar, { width: `${value}%` }]} />
      </View>
    </View>
  );
}

function History({ earlier }: { earlier: MyReading["earlier"] }) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const last = earlier.find((r) => r.endedOn)?.endedOn;
  if (earlier.length === 0) return null;
  return (
    <Text style={styles.info}>
      {t("book.history", { count: earlier.length })}
      {last && t("book.historyFinished", { month: format.monthYear(last) })}
    </Text>
  );
}

/** The other household members' status for the book; hidden when none. */
export function HouseholdReading({ book }: { book: BookDetail }) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const members =
    useLocalData((db) => householdReading(db, userId, book.id)) ?? [];
  if (members.length === 0) return null;

  const describe = (member: (typeof members)[number]) => {
    if (member.status === "read") {
      return member.endedOn
        ? t("household.readOn", { month: format.monthYear(member.endedOn) })
        : t("statuses.read");
    }
    if (member.status === "reading" && member.startedOn) {
      return t("household.readingSince", {
        date: format.day(member.startedOn),
      });
    }
    return t(`statuses.${member.status}`);
  };

  return (
    <View style={styles.household}>
      <Text style={sectionTitle} accessibilityRole="header">
        {t("household.title")}
      </Text>
      {members.map((member) => (
        <View key={member.user.id} style={styles.member}>
          <View
            style={[
              styles.avatar,
              { backgroundColor: coverColor(member.user.id) },
            ]}
          >
            <Text style={styles.initial}>
              {member.user.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.memberText}>
            <Text style={styles.name}>{member.user.name}</Text>
            <Text style={styles.describe}>{describe(member)}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  strong: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
    color: colors.ink,
  },
  info: { fontSize: 13, lineHeight: 20, color: colors.inkMuted },
  progress: { gap: 8 },
  progressLine: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
  },
  percent: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.border },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  household: {
    gap: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  member: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontSize: 14, fontWeight: "600", color: colors.white },
  memberText: { flex: 1, gap: 2 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.ink },
  describe: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
});
