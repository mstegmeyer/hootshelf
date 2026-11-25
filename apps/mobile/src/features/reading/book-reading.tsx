import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import {
  finishBook,
  type RefusalCode,
  setReadingStatus,
} from "../../data/queue.ts";
import {
  getMyReading,
  householdReading,
  type MyReading,
} from "../../data/reading.ts";
import { toIsoDate, useFormat } from "../../format.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { coverColor } from "../books/book-cover.tsx";
import { Section, sectionTitle } from "../books/section.tsx";
import { RowButton, TextButton } from "../connect/form-controls.tsx";
import { useSession } from "../session/session.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { useReadingRefusal } from "./refusal.ts";

type CurrentReading = NonNullable<MyReading["current"]>;

export const percent = (page: number, pageCount: number) =>
  Math.min(100, Math.round((page / pageCount) * 100));

export function ProgressBar({ value }: { value: number }) {
  return (
    <View style={styles.track}>
      <View style={[styles.bar, { width: `${value}%` }]} />
    </View>
  );
}

const statuses = ["want", "reading", "read", "abandoned"] as const;
type Status = (typeof statuses)[number];

/** The "Your reading" card of the book page, as the web's at phone width. */
export function YourReading({ book }: { book: BookDetail }) {
  const { t } = useTranslation("reading");
  const refusalMessage = useReadingRefusal();
  const userId = useSession().user?.id ?? "";
  const data = useLocalData((db) => getMyReading(db, userId, book.id));
  const waiting = useWaitingIds();
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  if (!data) return null;
  const { current } = data;

  const choose = (status: Status) => {
    if (status === current?.status) return;
    const date = toIsoDate(new Date());
    setRefusal(
      saveChange((db, actor) =>
        status === "read"
          ? finishBook(db, actor, { bookId: book.id, date })
          : setReadingStatus(db, actor, { bookId: book.id, status, date }),
      ),
    );
  };

  return (
    <Section title={t("book.title")}>
      <SegmentedControl
        label={t("book.status")}
        value={current?.status}
        options={statuses.map((status) => ({
          value: status,
          label: t(`statuses.${status}`),
          disabled: status === "abandoned" && current?.status === "read",
        }))}
        onChange={choose}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
      {current && (
        <View style={styles.card}>
          <StatusBody
            book={book}
            current={current}
            onFinish={() => choose("read")}
          />
          {waiting.readings.has(current.id) && <WaitingMark />}
          <History earlier={data.earlier} />
        </View>
      )}
    </Section>
  );
}

function StatusBody({
  book,
  current,
  onFinish,
}: {
  book: BookDetail;
  current: CurrentReading;
  onFinish: () => void;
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
          <View style={styles.actions}>
            <View style={styles.mainAction}>
              <RowButton
                primary
                label={t("book.updateProgress")}
                onPress={() =>
                  router.push({
                    pathname: "/progress",
                    params: { bookId: book.id },
                  })
                }
              />
            </View>
            <View style={styles.otherAction}>
              <RowButton label={t("book.finished")} onPress={onFinish} />
            </View>
          </View>
          <StartDate startedOn={current.startedOn} />
        </>
      );
    case "read":
      return (
        <>
          <View style={styles.finished}>
            <Text style={[styles.strong, styles.finishedText]}>
              {current.endedOn
                ? t("book.finishedOn", { date: format.day(current.endedOn) })
                : t("book.finishedUndated")}
            </Text>
            <TextButton
              label={t("book.changeDate")}
              onPress={() =>
                router.push({
                  pathname: "/finish-date",
                  params: { bookId: book.id },
                })
              }
            />
          </View>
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
      <ProgressBar value={value} />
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
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  mainAction: { flexGrow: 1, flexBasis: 140 },
  otherAction: { flexGrow: 1, flexBasis: 100 },
  finished: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
  },
  finishedText: { flexShrink: 1 },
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
