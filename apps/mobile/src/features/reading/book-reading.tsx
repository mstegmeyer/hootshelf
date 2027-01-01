import {
  actionTimes,
  audiobookOnly,
  clock,
  firstLine,
  isSameDay,
  reachedPercent,
} from "@hootshelf/core";
import { router } from "expo-router";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { BookDetail } from "../../data/library.ts";
import {
  finishBook,
  type RefusalCode,
  reopenBook,
  setReview,
} from "../../data/queue.ts";
import type { ReadingStatus } from "../../data/queue-types.ts";
import {
  getMyReading,
  householdReading,
  type MyReading,
} from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { coverColor } from "../books/cover-place.ts";
import { heldBook } from "../books/removal.ts";
import { Section, sectionTitleStyle } from "../books/section.tsx";
import { StatusLine } from "../books/status-line.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { Chevron } from "../shell/chevron.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useHeld } from "../sync/held.ts";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { BuyLink } from "./buy-link.tsx";
import {
  chooseStatus,
  clearingKey,
  dropClearing,
  replaceClearing,
  statusKey,
  useHoldClearing,
  useIsCleared,
} from "./clear-status.ts";
import { EditButton } from "./edit-button.tsx";
import { PageEdge } from "./page-edge.tsx";
import { useReadingRefusal } from "./refusal.ts";
import { StarPicker, Stars } from "./stars.tsx";
import { statusIcons } from "./status-icons.ts";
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

/**
 * The "Reading" card of the book page: the status, chosen on a sheet, and
 * what goes with it. `onLeave` is called when clearing the status took the
 * book out of the library.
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
  const reachable = useServerReachable();
  const userId = useSession().user?.id ?? "";
  const data = useLocalData((db) => getMyReading(db, userId, book.id));
  const waiting = useWaitingIds();
  const pick = usePickSheet();
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const finish = useFinish({ from: "page", onLeave });
  const holdClearing = useHoldClearing(book, onLeave);
  const notFinished = useNotFinished(book, setRefusal);
  const statusRow = useRef<HostInstance>(null);
  const [chosen, setChosen] = useState<ReadingStatus | null>(null);
  const current = data?.current ?? null;
  const isCleared = useIsCleared();
  const shown = current && !isCleared(current) ? current : null;
  // The phone's copy loses it before the row that says so has closed.
  const [cleared, setCleared] = useState<CurrentReading | null>(null);
  const clearedKey = cleared && statusKey(cleared);
  if (current && !shown && statusKey(current) !== clearedKey) {
    setCleared(current);
  }
  const inCard = current ?? (cleared && isCleared(cleared) ? cleared : null);
  // The one that was cleared is another one by now, or was set again.
  const { has } = useHeld();
  const isOutdated = has(clearingKey(book.id)) && shown !== null;
  const isBookHeld = has(heldBook(book.id));
  useEffect(() => {
    if (isOutdated) dropClearing(book.id);
  }, [isOutdated, book.id]);
  if (!data) return null;

  const choose = (status: ReadingStatus) => {
    const tell = (refused: RefusalCode | null) => {
      setChosen(null);
      setRefusal(refused);
    };
    const isSet =
      status === "read"
        ? replaceClearing(book.id, () => {
            // Not `current`: the sheet may have stayed open while a clearing was sent.
            const seen = getMyReading(localDb, userId, book.id)?.current;
            if (seen?.status === "read") return tell(null);
            tell(finish(book, seen ? { status: seen.status } : null).refused);
          })
        : chooseStatus(book.id, status, tell);
    if (!isSet) setChosen(status);
  };

  const openStatuses = () =>
    pick({
      kind: "status",
      title: t("book.status"),
      value: shown?.status,
      onPick: (choice) => {
        if (choice !== "clear" && choice !== "notFinished") choose(choice);
        else if (!shown) return;
        else if (choice === "clear") holdClearing(shown);
        else notFinished(shown);
      },
    });

  return (
    <Section title={t("book.title")}>
      <View style={styles.card}>
        <StatusRow
          ref={statusRow}
          status={chosen ?? shown?.status}
          disabled={isBookHeld}
          onPress={openStatuses}
        />
        {inCard && (
          <HeldRow
            held={statusKey(inCard)}
            label={t("book.cleared")}
            // What comes back below it has no name of its own.
            nameRef={statusRow}
            slimStyle={styles.body}
          >
            <View style={styles.body}>
              <StatusBody
                book={book}
                current={inCard}
                reachable={reachable}
                fixed={isBookHeld}
              />
              {data.onWishlist && <BuyLink book={book} />}
              {waiting.readings.has(inCard.id) && <WaitingMark />}
              <History earlier={data.earlier} />
              {!reachable && <NeedsServerHint />}
            </View>
          </HeldRow>
        )}
      </View>
      {shown?.status === "read" && (
        <Text style={styles.info}>{t("review.visible")}</Text>
      )}
      <RefusalText message={refusal && refusalMessage(refusal)} />
    </Section>
  );
}

/** "Status" and the current one in words; pressing it lists the statuses. */
function StatusRow({
  ref,
  status,
  disabled,
  onPress,
}: {
  ref: RefObject<HostInstance | null>;
  status: ReadingStatus | undefined;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const name = status ? t(`statuses.${status}`) : t("book.notSet");
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={t("book.status")}
      accessibilityValue={{ text: name }}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.statusRow,
        (pressed || disabled) && styles.pressed,
      ]}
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

function StatusBody({
  book,
  current,
  reachable,
  fixed,
}: {
  book: BookDetail;
  current: CurrentReading;
  reachable: boolean;
  /** Nothing can be changed, because the book is about to go. */
  fixed: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "library"]);
  const format = useFormat();
  const { readFormat } = useSyncState();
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
          {fixed ? (
            <PageReached page={current.page} time={current.time} book={book} />
          ) : (
            // Keyed, as a pane shows one book after the other.
            <PageEdge
              key={book.id}
              book={book}
              page={current.page}
              time={current.time}
              timeOnly={audiobookOnly(book)}
            />
          )}
          <StartDate
            bookId={book.id}
            startedOn={current.startedOn}
            disabled={!reachable || fixed}
          />
        </>
      );
    case "read":
      return (
        <>
          <Review book={book} current={current} fixed={fixed} />
          <Text style={styles.info}>
            {readFormat &&
              current.format &&
              `${t(`library:format.${current.format}`)} · `}
            {readDates(current)}
          </Text>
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
 * opens the `/edit-reading` sheet for the note, the format and the dates.
 */
function Review({
  book,
  current,
  fixed,
}: {
  book: BookDetail;
  current: CurrentReading;
  fixed: boolean;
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
        <StarPicker rating={current.rating} disabled={fixed} onChange={rate} />
        <EditButton
          label={t("review.noteAndDates")}
          disabled={fixed}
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

/**
 * Puts a finished book back to Reading: at once, with Undo, unless the server
 * would remove a rating or a note with it, which the system's confirmation
 * asks about.
 */
function useNotFinished(
  book: BookDetail,
  onRefusal: (refusal: RefusalCode | null) => void,
) {
  const { t } = useTranslation(["reading", "common"]);
  const refusalMessage = useReadingRefusal();
  const { reopenKeepsReview } = useSyncState();

  return (current: CurrentReading) => {
    const losesReview =
      !reopenKeepsReview && (current.rating !== null || current.note !== null);
    const reopen = () => {
      const refused = saveChange((db, actor) =>
        reopenBook(db, actor, { bookId: book.id }),
      );
      onRefusal(refused);
      // Undo could not bring back a rating or a note.
      if (refused || losesReview) return;
      showSnackbar({
        message: t("book.notFinishedDone"),
        undoMs: actionTimes.undo,
        action: {
          label: t("finishedToast.undo"),
          onPress: () => {
            dropClearing(book.id);
            const again = saveChange((db, actor) =>
              finishBook(db, actor, { bookId: book.id, date: current.endedOn }),
            );
            if (again) {
              showSnackbar({ message: refusalMessage(again), tone: "error" });
            }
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
  disabled,
}: {
  bookId: string;
  startedOn: string | null;
  disabled: boolean;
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
        disabled={disabled}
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
