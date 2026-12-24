import { clock, firstLine, reachedPercent, toIsoDate } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import {
  finishBook,
  type RefusalCode,
  reopenBook,
  setReadingStatus,
  setReview,
} from "../../data/queue.ts";
import {
  getMyReading,
  householdReading,
  type MyReading,
} from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { coverColor } from "../books/book-cover.tsx";
import { Section, sectionTitleStyle } from "../books/section.tsx";
import { StatusLine } from "../books/status-line.tsx";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { BuyLink } from "./buy-link.tsx";
import { useReadingRefusal } from "./refusal.ts";
import { StarPicker, Stars } from "./stars.tsx";
import { useFinish } from "./use-finish.ts";

type CurrentReading = NonNullable<MyReading["current"]>;

export function ProgressBar({ value }: { value: number }) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.track}>
      <View style={[styles.bar, { width: `${value}%` }]} />
    </View>
  );
}

const statuses = ["want", "reading", "read", "abandoned"] as const;
type Status = (typeof statuses)[number];

const statusIcons = {
  want: "bookmark",
  reading: "book",
  read: "checkmark.circle",
  abandoned: "stop.circle",
} as const;

/**
 * The "Reading progress" card of the book page, as the web's at phone width.
 * `onLeave` is called when clearing the status took the book out of the
 * library.
 */
export function YourReading({
  book,
  onLeave,
}: {
  book: BookDetail;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const refusalMessage = useReadingRefusal();
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const userId = useSession().user?.id ?? "";
  const data = useLocalData((db) => getMyReading(db, userId, book.id));
  const waiting = useWaitingIds();
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const finish = useFinish({ onLeave });
  const clear = useMutation({
    mutationFn: () =>
      callServer((api) =>
        api.reading.books[":bookId"].$delete({ param: { bookId: book.id } }),
      ),
    onSuccess: ({ bookKept }) => {
      if (!bookKept) onLeave();
      refresh();
    },
  });
  if (!data) return null;
  const { current } = data;

  const choose = (status: Status) => {
    if (status === current?.status) return;
    if (status === "read") {
      setRefusal(finish(book, current && { status: current.status }));
      return;
    }
    const date = toIsoDate(new Date());
    setRefusal(
      saveChange((db, actor) =>
        setReadingStatus(db, actor, { bookId: book.id, status, date }),
      ),
    );
  };

  return (
    <Section
      title={t("book.title")}
      aside={
        current && (
          <ClearStatus
            current={current}
            disabled={!reachable || clear.isPending}
            onClear={() => clear.mutate()}
          />
        )
      }
    >
      <SegmentedControl
        label={t("book.status")}
        value={current?.status}
        options={statuses.map((status) => ({
          value: status,
          label: t(`statuses.${status}`),
          icon: statusIcons[status],
          disabled: status === "abandoned" && current?.status === "read",
        }))}
        onChange={choose}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
      <RefusalText message={clear.error && errorMessage(clear.error)} />
      {current && (
        <View style={styles.card}>
          <StatusBody book={book} current={current} reachable={reachable} />
          {data.onWishlist && <BuyLink book={book} />}
          {waiting.readings.has(current.id) && <WaitingMark />}
          <History earlier={data.earlier} />
          {!reachable && <NeedsServerHint />}
        </View>
      )}
    </Section>
  );
}

/**
 * "Clear status", after the system's confirmation unless clearing loses no
 * more than a plain status, as the web asks.
 */
function ClearStatus({
  current,
  disabled,
  onClear,
}: {
  current: CurrentReading;
  disabled: boolean;
  onClear: () => void;
}) {
  const { t } = useTranslation(["reading", "common"]);
  const format = useFormat();
  const ask =
    current.page !== null ||
    current.time !== null ||
    current.startedOn !== null ||
    current.status === "read" ||
    current.status === "abandoned";

  const confirm = () => {
    const removed = [
      t("book.clearStatus", { status: t(`statuses.${current.status}`) }),
      current.startedOn &&
        t("book.started", { date: format.day(current.startedOn) }),
      current.page !== null && t("book.clearProgress", { page: current.page }),
      current.status === "read" &&
        (current.endedOn
          ? t("book.finishedOn", { date: format.day(current.endedOn) })
          : t("book.finishedUndated")),
      current.status === "abandoned" &&
        current.endedOn &&
        t("book.stoppedOn", { date: format.day(current.endedOn) }),
    ].filter((item) => typeof item === "string");
    Alert.alert(
      t("book.clearTitle"),
      [t("book.clearText"), ...removed.map((item) => `• ${item}`)].join("\n"),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        { text: t("book.clear"), style: "destructive", onPress: onClear },
      ],
    );
  };

  return (
    <TextButton
      label={t("book.clear")}
      disabled={disabled}
      onPress={ask ? confirm : onClear}
    />
  );
}

function StatusBody({
  book,
  current,
  reachable,
}: {
  book: BookDetail;
  current: CurrentReading;
  reachable: boolean;
}) {
  const styles = useThemed(themedStyles);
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
          <PageReached page={current.page} time={current.time} book={book} />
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
          <StartDate
            bookId={book.id}
            startedOn={current.startedOn}
            reachable={reachable}
          />
        </>
      );
    case "read":
      return (
        <>
          <View style={styles.dateLine}>
            <Text style={[styles.strong, styles.dateText]}>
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
          <Review book={book} current={current} />
          <StartDate
            bookId={book.id}
            startedOn={current.startedOn}
            reachable={reachable}
          />
          <NotFinished book={book} current={current} />
        </>
      );
    case "abandoned":
      return (
        <>
          <PageReached page={current.page} time={current.time} book={book} />
          {current.endedOn && (
            <Text style={styles.info}>
              {t("book.stoppedOn", { date: format.day(current.endedOn) })}
            </Text>
          )}
        </>
      );
  }
}

/**
 * The rating of a finished book, chosen with a tap, and its note, written in
 * the `/review-note` sheet.
 */
function Review({
  book,
  current,
}: {
  book: BookDetail;
  current: CurrentReading;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const refusalMessage = useReadingRefusal();
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const rate = (rating: number | null) =>
    setRefusal(
      saveChange((db, actor) =>
        setReview(db, actor, {
          bookId: book.id,
          readingId: current.id,
          rating,
        }),
      ),
    );
  return (
    <View style={styles.review}>
      <StarPicker rating={current.rating} onChange={rate} />
      {current.note && <Text style={styles.note}>{current.note}</Text>}
      <View style={styles.noteAction}>
        <TextButton
          label={t(current.note ? "review.editNote" : "review.addNote")}
          onPress={() =>
            router.push({
              pathname: "/review-note",
              params: { bookId: book.id },
            })
          }
        />
      </View>
      <Text style={styles.info}>{t("review.visible")}</Text>
      <RefusalText message={refusal && refusalMessage(refusal)} />
    </View>
  );
}

/**
 * Puts a finished book back to Reading: at once, with Undo, unless a rating or
 * a note would go with it, which the system's confirmation asks about.
 */
function NotFinished({
  book,
  current,
}: {
  book: BookDetail;
  current: CurrentReading;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "common"]);
  const refusalMessage = useReadingRefusal();
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const losesReview = current.rating !== null || current.note !== null;

  const reopen = () => {
    const refused = saveChange((db, actor) =>
      reopenBook(db, actor, { bookId: book.id }),
    );
    setRefusal(refused);
    // Undo could not bring back a rating or a note.
    if (refused || losesReview) return;
    showSnackbar({
      message: t("book.notFinishedDone"),
      action: {
        label: t("finishedToast.undo"),
        onPress: () => {
          const again = saveChange((db, actor) =>
            finishBook(db, actor, { bookId: book.id, date: current.endedOn }),
          );
          if (again) showSnackbar({ message: refusalMessage(again) });
        },
      },
    });
  };
  const confirm = () =>
    Alert.alert(t("book.notFinishedTitle"), t("book.notFinishedText"), [
      { text: t("common:form.cancel"), style: "cancel" },
      { text: t("book.notFinished"), style: "destructive", onPress: reopen },
    ]);

  return (
    <View style={styles.noteAction}>
      <TextButton
        label={t("book.notFinished")}
        onPress={losesReview ? confirm : reopen}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
    </View>
  );
}

function StartDate({
  bookId,
  startedOn,
  reachable,
}: {
  bookId: string;
  startedOn: string | null;
  reachable: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const format = useFormat();
  return (
    <View style={styles.dateLine}>
      <Text style={[styles.info, styles.dateText]}>
        {startedOn
          ? t("book.started", { date: format.day(startedOn) })
          : t("book.startedUndated")}
      </Text>
      <TextButton
        label={t("book.changeStartDate")}
        disabled={!reachable}
        onPress={() =>
          router.push({ pathname: "/start-date", params: { bookId } })
        }
      />
    </View>
  );
}

export function PageReached({
  page,
  time,
  book,
}: {
  page: number | null;
  time: number | null;
  book: { pageCount: number | null; duration: number | null };
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  if (page === null && time === null) {
    return <Text style={styles.info}>{t("book.noProgress")}</Text>;
  }
  const value = reachedPercent({ page, time }, book);
  if (value === null) {
    return (
      <Text style={styles.strong}>
        {time === null ? t("page", { page }) : clock(time)}
      </Text>
    );
  }
  const place =
    time === null
      ? t("pageOf", { page, total: book.pageCount })
      : t("timeOf", { time: clock(time), total: clock(book.duration ?? 0) });
  return (
    <View style={styles.progress}>
      <View style={styles.progressLine}>
        <Text style={styles.strong}>{place}</Text>
        <Text style={styles.percent}>{t("percent", { percent: value })}</Text>
      </View>
      <ProgressBar value={value} />
    </View>
  );
}

function History({ earlier }: { earlier: MyReading["earlier"] }) {
  const styles = useThemed(themedStyles);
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
  const sectionTitle = useThemed(sectionTitleStyle);
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const members =
    useLocalData((db) => householdReading(db, userId, book.id))?.items ?? [];
  if (members.length === 0) return null;

  const describe = (member: (typeof members)[number]) => {
    if (member.status === "read") {
      if (!member.endedOn) return t("statuses.read");
      const month = format.monthYear(member.endedOn);
      return (
        <StatusLine
          icon="finished"
          label={t("household.readOn", { month })}
          style={styles.describe}
        >
          {month}
        </StatusLine>
      );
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
            {member.status === "read" && member.endedOn ? (
              describe(member)
            ) : (
              <Text style={styles.describe}>{describe(member)}</Text>
            )}
            {member.rating !== null && <Stars rating={member.rating} />}
            {member.note && (
              <Text style={styles.describe} numberOfLines={1}>
                {firstLine(member.note)}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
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
    dateLine: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: 12,
    },
    dateText: { flexShrink: 1 },
    review: { gap: 6 },
    note: { fontSize: 15, lineHeight: 22, color: colors.ink },
    noteAction: { alignItems: "flex-start" },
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
    name: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    describe: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
