import {
  clock,
  firstLine,
  isSameDay,
  reachedPercent,
  toIsoDate,
} from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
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
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { coverColor } from "../books/book-cover.tsx";
import { Section, sectionTitleStyle } from "../books/section.tsx";
import { StatusLine } from "../books/status-line.tsx";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import { Chevron } from "../shell/chevron.tsx";
import { RowButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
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
 * The "Reading" card of the book page: the status, chosen from a menu, and
 * what goes with it. `onLeave` is called when clearing the status took the
 * book out of the library.
 */
export function YourReading({
  book,
  canOpen,
  onLeave,
}: {
  book: BookDetail;
  /** The header has a Read or Listen button, which stays the only filled one. */
  canOpen: boolean;
  onLeave: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "common", "sync", "reader"]);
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
  const clearStatus = useClearStatus(() => clear.mutate());
  const notFinished = useNotFinished(book, setRefusal);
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

  const openMenu = () =>
    showActionMenu({
      title: t("book.status"),
      message: current && !reachable ? t("sync:needsServer") : undefined,
      cancel: t("common:form.cancel"),
      actions: [
        ...statuses.map((status) => ({
          label:
            status === "reading" && current?.status === "read"
              ? t("reader:readAgain")
              : t(`statuses.${status}`),
          checked: status === current?.status,
          disabled: status === "abandoned" && current?.status === "read",
          onPress: () => choose(status),
        })),
        ...(current?.status === "read"
          ? [
              {
                label: t("book.notFinished"),
                separated: true,
                onPress: () => notFinished(current),
              },
            ]
          : []),
        ...(current
          ? [
              {
                label: t("book.clear"),
                separated: current.status !== "read",
                disabled: !reachable || clear.isPending,
                onPress: () => clearStatus(current),
              },
            ]
          : []),
      ],
    });

  return (
    <Section title={t("book.title")}>
      <View style={styles.card}>
        <StatusRow status={current?.status} onPress={openMenu} />
        {current && (
          <View style={styles.body}>
            <StatusBody
              book={book}
              current={current}
              canOpen={canOpen}
              reachable={reachable}
            />
            {data.onWishlist && <BuyLink book={book} />}
            {waiting.readings.has(current.id) && <WaitingMark />}
            <History earlier={data.earlier} />
            {!reachable && <NeedsServerHint />}
          </View>
        )}
      </View>
      {current?.status === "read" && (
        <Text style={styles.info}>{t("review.visible")}</Text>
      )}
      <RefusalText message={refusal && refusalMessage(refusal)} />
      <RefusalText message={clear.error && errorMessage(clear.error)} />
    </Section>
  );
}

/** "Status" and the current one in words; pressing it lists the statuses. */
function StatusRow({
  status,
  onPress,
}: {
  status: Status | undefined;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const name = status ? t(`statuses.${status}`) : t("book.notSet");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("book.status")}
      accessibilityValue={{ text: name }}
      onPress={onPress}
      style={({ pressed }) => [styles.statusRow, pressed && styles.pressed]}
    >
      <Text style={styles.statusLabel}>{t("book.statusRow")}</Text>
      <View style={styles.statusValue}>
        {status && (
          <PlatformSymbol
            name={statusIcons[status]}
            size={18}
            color={colors.accent}
          />
        )}
        <Text style={[styles.statusName, !status && styles.notSet]}>
          {name}
        </Text>
        <Chevron direction="down" />
      </View>
    </Pressable>
  );
}

/**
 * Clearing the status, after the system's confirmation unless it loses no
 * more than a plain status, as the web asks.
 */
function useClearStatus(onClear: () => void) {
  const { t } = useTranslation(["reading", "common"]);
  const format = useFormat();

  return (current: CurrentReading) => {
    const ask =
      current.page !== null ||
      current.time !== null ||
      current.startedOn !== null ||
      current.status === "read" ||
      current.status === "abandoned";
    if (!ask) return onClear();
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
}

function StatusBody({
  book,
  current,
  canOpen,
  reachable,
}: {
  book: BookDetail;
  current: CurrentReading;
  canOpen: boolean;
  reachable: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const format = useFormat();
  const readDates = ({ startedOn, endedOn }: CurrentReading) => {
    if (startedOn && endedOn && !isSameDay(startedOn, endedOn)) {
      return `${format.day(startedOn)} – ${format.day(endedOn)}`;
    }
    if (endedOn) return t("book.finishedOn", { date: format.day(endedOn) });
    if (startedOn) {
      return t("book.startedEndUnknown", { date: format.day(startedOn) });
    }
    return t("book.finishedUndated");
  };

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
          <StartDate
            bookId={book.id}
            startedOn={current.startedOn}
            reachable={reachable}
          />
          <RowButton
            primary={!canOpen}
            label={t("book.updateProgress")}
            onPress={() =>
              router.push({
                pathname: "/progress",
                params: { bookId: book.id },
              })
            }
          />
        </>
      );
    case "read":
      return (
        <>
          <Review book={book} current={current} />
          <Text style={styles.info}>{readDates(current)}</Text>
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
 * The rating of a finished book, chosen with a tap, and its note; the pencil
 * opens the `/edit-reading` sheet for the note and the dates.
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
    <View>
      <View style={styles.editLine}>
        <StarPicker rating={current.rating} onChange={rate} />
        <EditButton
          label={t("review.noteAndDates")}
          onPress={() =>
            router.push({
              pathname: "/edit-reading",
              params: { bookId: book.id },
            })
          }
        />
      </View>
      {current.note && <Text style={styles.note}>{current.note}</Text>}
      <RefusalText message={refusal && refusalMessage(refusal)} />
    </View>
  );
}

function EditButton({
  label,
  disabled = false,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
    >
      <PlatformSymbol
        name="pencil"
        size={20}
        color={disabled ? colors.control : colors.accent}
      />
    </Pressable>
  );
}

/**
 * Puts a finished book back to Reading: at once, with Undo, unless a rating or
 * a note would go with it, which the system's confirmation asks about.
 */
function useNotFinished(
  book: BookDetail,
  onRefusal: (refusal: RefusalCode | null) => void,
) {
  const { t } = useTranslation(["reading", "common"]);
  const refusalMessage = useReadingRefusal();

  return (current: CurrentReading) => {
    const losesReview = current.rating !== null || current.note !== null;
    const reopen = () => {
      const refused = saveChange((db, actor) =>
        reopenBook(db, actor, { bookId: book.id }),
      );
      onRefusal(refused);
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
    if (!losesReview) return reopen();
    Alert.alert(t("book.notFinishedTitle"), t("book.notFinishedText"), [
      { text: t("common:form.cancel"), style: "cancel" },
      { text: t("book.notFinished"), style: "destructive", onPress: reopen },
    ]);
  };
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
    <View style={styles.editLine}>
      <Text style={[styles.info, styles.dateText]}>
        {startedOn
          ? t("book.started", { date: format.day(startedOn) })
          : t("book.startedUndated")}
      </Text>
      <EditButton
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
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    statusRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      // A wrapping row puts its lines at the top unless told otherwise.
      alignContent: "center",
      justifyContent: "space-between",
      columnGap: 12,
      minHeight: 52,
      paddingHorizontal: 14,
    },
    pressed: { opacity: 0.5 },
    statusLabel: { fontSize: 15, lineHeight: 22, color: colors.ink },
    statusValue: { flexDirection: "row", alignItems: "center", gap: 8 },
    statusName: {
      fontSize: 15,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.accent,
    },
    notSet: { color: colors.inkMuted },
    body: {
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    strong: {
      fontSize: 15,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
    },
    info: { fontSize: 13, lineHeight: 20, color: colors.inkMuted },
    editLine: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: 12,
    },
    dateText: { flexShrink: 1 },
    edit: {
      width: 44,
      height: 44,
      // The pencil, not its touch area, lines up with the card's edge.
      marginRight: -12,
      alignItems: "center",
      justifyContent: "center",
    },
    note: { fontSize: 15, lineHeight: 22, color: colors.ink },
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
