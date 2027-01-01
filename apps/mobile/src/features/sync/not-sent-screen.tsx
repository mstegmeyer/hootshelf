import { clock, excerpt, formatPath } from "@hootshelf/core";
import { router, Stack } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { getBook } from "../../data/library.ts";
import {
  discardRefused,
  discardStuck,
  listRefused,
  listStuck,
  type RefusedChange,
  retryStuck,
  type StuckChange,
} from "../../data/queue-list.ts";
import { isToday, useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { NoneBox } from "../books/section.tsx";
import { useCard } from "../shell/card.ts";
import { openBook } from "../shell/chosen-book.ts";
import { readableColumn } from "../shell/layout.ts";
import { PageScroll } from "../shell/page-scroll.tsx";
import { titleFont } from "../shell/title-font.ts";
import { Toolbar } from "../shell/toolbar";
import { refresh } from "./refresh.ts";

/**
 * The changes the server keeps failing on, which hold back those after them,
 * and the changes it refused, each with why, until they are discarded.
 */
export function NotSentScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("sync");
  const refused = useLocalData(listRefused);
  const stuck = useLocalData(listStuck);

  return (
    <>
      <Stack.Screen options={{ title: t("notSent.title") }} />
      <Toolbar placement="right">
        <Toolbar.Button variant="done" onPress={() => router.back()}>
          {t("notSent.done")}
        </Toolbar.Button>
      </Toolbar>
      <PageScroll contentContainerStyle={styles.content}>
        {refused.length === 0 && stuck.length === 0 && (
          <NoneBox text={t("notSent.empty")} />
        )}
        {stuck.length > 0 && (
          <>
            {refused.length > 0 && (
              <Text accessibilityRole="header" style={styles.heading}>
                {t("notSent.stuck.title")}
              </Text>
            )}
            <Text style={styles.intro}>{t("notSent.stuck.intro")}</Text>
            {stuck.map((change) => (
              <Stuck key={change.id} change={change} />
            ))}
          </>
        )}
        {refused.length > 0 && (
          <>
            {stuck.length > 0 && (
              <Text accessibilityRole="header" style={styles.heading}>
                {t("notSent.refusedTitle")}
              </Text>
            )}
            <Text style={styles.intro}>{t("notSent.intro")}</Text>
            {refused.map((change) => (
              <Refused key={change.id} change={change} />
            ))}
          </>
        )}
      </PageScroll>
    </>
  );
}

function Refused({ change }: { change: RefusedChange }) {
  const { t } = useTranslation(["sync", "reading", "common"]);
  const format = useFormat();
  const duration = useLocalData((db) =>
    change.book ? getBook(db, change.book.id)?.duration : undefined,
  );
  return (
    <ChangeCard
      change={change}
      reason={reason(t, change, duration ? format.length(duration) : "")}
      onDiscard={() => discardRefused(localDb, change.id)}
    />
  );
}

function Stuck({ change }: { change: StuckChange }) {
  const { t } = useTranslation("sync");
  return (
    <ChangeCard
      change={change}
      reason={t("notSent.stuck.reason", {
        count: change.failures,
        code: change.error.code,
      })}
      onDiscard={() => {
        discardStuck(localDb, change.id);
        // The next pull takes back what the change showed.
        refresh();
      }}
      onTryAgain={() => {
        retryStuck(localDb, change.id);
        refresh();
      }}
    />
  );
}

function ChangeCard({
  change,
  reason,
  onDiscard,
  onTryAgain,
}: {
  change: RefusedChange;
  reason: string;
  onDiscard: () => void;
  onTryAgain?: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation([
    "sync",
    "reading",
    "loans",
    "statistics",
    "marks",
    "library",
    "common",
  ]);
  const format = useFormat();
  const made = isToday(change.queuedAt)
    ? t("notSent.madeToday", { time: format.time(change.queuedAt) })
    : t("notSent.madeOn", { date: format.dateTime(change.queuedAt) });
  const title = change.book
    ? change.kind === "markPut" || change.kind === "markDelete"
      ? t(
          change.passage === null ? "marks:notSent" : "marks:notSentHighlight",
          { title: change.book.title },
        )
      : change.book.title
    : change.kind === "goal"
      ? t("statistics:goal.dialogTitle", { year: change.year })
      : "";

  const what = attempt(t, format.day, change);
  const details = typedDetails(t, format, change).filter(({ value }) => value);
  const book = change.book;
  const confirmDiscard = () =>
    Alert.alert(
      t("notSent.discardTitle"),
      t("notSent.discardMessage", { change: `${title}\n${what}` }),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("notSent.discard"),
          style: "destructive",
          onPress: onDiscard,
        },
      ],
    );

  return (
    <View style={[styles.card, useCard()]}>
      <Pressable
        accessibilityRole={book ? "link" : undefined}
        disabled={!book}
        onPress={() => {
          if (!book) return;
          router.back();
          openBook("/", book.id);
        }}
        style={({ pressed }) => [styles.details, pressed && styles.pressed]}
      >
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.attempt}>{what}</Text>
        <Text style={styles.made}>{made}</Text>
      </Pressable>
      {details.map(({ label, value }) => (
        <View key={label}>
          <Text style={styles.detailLabel}>{label}</Text>
          <Text selectable style={styles.detailValue}>
            {value}
          </Text>
        </View>
      ))}
      <Text style={styles.reason}>{reason}</Text>
      <View style={styles.actions}>
        {onTryAgain && (
          <Pressable
            accessibilityRole="button"
            hitSlop={12}
            onPress={onTryAgain}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <Text style={styles.tryAgainLabel}>{t("notSent.tryAgain")}</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={confirmDiscard}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.discardLabel}>{t("notSent.discard")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function attempt(
  t: TFunction<["sync", "reading", "marks", "common"]>,
  day: (value: string) => string,
  change: RefusedChange,
): string {
  switch (change.kind) {
    case "markPut":
    case "markDelete": {
      if (change.passage !== null) {
        const passage = `"${excerpt(change.passage)}"`;
        return change.kind === "markPut"
          ? passage
          : `${t("marks:removeHighlight")} · ${passage}`;
      }
      const place =
        change.time !== null
          ? clock(change.time)
          : change.page !== null
            ? t("marks:page", { page: change.page })
            : "";
      return change.kind === "markPut"
        ? place
        : `${t("marks:remove")} · ${place}`;
    }
    case "status":
      return t(`notSent.attempts.${change.status}`, { date: day(change.date) });
    case "progress":
      return change.time === null
        ? t("notSent.attempts.progress", {
            page: change.page,
            date: day(change.date),
          })
        : `${t("reading:progress.time")} ${clock(change.time)} · ${day(change.date)}`;
    case "finish":
      return change.date === null
        ? t("notSent.attempts.finishUndated")
        : t("notSent.attempts.finish", { date: day(change.date) });
    case "reopen":
      return t("notSent.attempts.reopen");
    case "review":
      return t("notSent.attempts.review");
    case "lend":
    case "return":
      return t(`notSent.attempts.${change.kind}`, {
        name: change.contactName,
        date: day(change.date),
      });
    case "editLoan":
      return t("notSent.attempts.editLoan", { name: change.contactName });
    case "pageCount":
      return t("notSent.attempts.pageCount", { count: change.pageCount });
    case "remove":
      return change.count > 1
        ? t("notSent.attempts.removeWith", { count: change.count - 1 })
        : t("notSent.attempts.remove");
    case "goal":
      return t(
        change.removed
          ? "notSent.attempts.removeGoal"
          : "notSent.attempts.setGoal",
        { year: change.year },
      );
    case "removeProgress":
      return t("notSent.attempts.removeProgress", {
        date: day(change.date),
        place:
          change.time === null
            ? t("reading:page", { page: change.page })
            : clock(change.time),
      });
    case "moveCopy":
      return change.place
        ? t("notSent.attempts.moveCopy", { place: formatPath(change.place) })
        : t("notSent.attempts.clearPlace");
    case "wantPlace":
      return t("notSent.attempts.wantPlace");
  }
}

/** What was typed into the change and `attempt` does not say, with its label. */
function typedDetails(
  t: TFunction<
    ["sync", "reading", "loans", "statistics", "marks", "library", "common"]
  >,
  format: ReturnType<typeof useFormat>,
  change: RefusedChange,
): { label: string; value: string | null }[] {
  const number = (value: number | null) =>
    value === null ? null : format.number(value);
  const day = (value: string | null) => value && format.day(value);
  switch (change.kind) {
    case "markPut":
      return [{ label: t("marks:note"), value: change.note }];
    case "progress":
    case "finish":
      return [
        {
          label: t("reading:progress.totalPages"),
          value: number(change.pageCount),
        },
      ];
    case "review":
      return [
        {
          label: t("reading:review.rating"),
          value:
            change.rating === null
              ? null
              : t("reading:review.stars", { rating: change.rating }),
        },
        { label: t("reading:review.note"), value: change.note },
        {
          label: t("reading:format.readAs"),
          value:
            change.format === undefined
              ? null
              : change.format === null
                ? t("statistics:byFormat.none")
                : t(`library:format.${change.format}`),
        },
      ];
    case "lend":
      return [
        { label: t("loans:edit.dueOn"), value: day(change.dueOn) },
        { label: t("loans:edit.note"), value: change.note },
      ];
    case "editLoan":
      return [
        { label: t("loans:edit.startedOn"), value: day(change.startedOn) },
        { label: t("loans:edit.endedOn"), value: day(change.endedOn) },
        { label: t("loans:edit.dueOn"), value: day(change.dueOn) },
        { label: t("loans:edit.note"), value: change.note },
      ];
    case "goal":
      return [
        {
          label: t("statistics:goal.booksLabel"),
          value: number(change.books),
        },
        {
          label: t("statistics:goal.pagesLabel"),
          value: number(change.pages),
        },
      ];
    default:
      return [];
  }
}

// The codes the server answers these requests with. Where one code has
// several causes, the kind of change tells which it was. `conflict` and
// `bad_request` stand for several rules on servers before 1.0.
function reason(
  t: TFunction<["sync", "reading", "common"]>,
  change: RefusedChange,
  length: string,
) {
  const { code } = change.error;
  switch (code) {
    case "beyond_end":
      return t("reading:refused.beyondEnd", { total: length });
    case "beyond_last_page":
      return t(
        change.kind === "pageCount"
          ? "notSent.reasons.badRequest.pageCount"
          : "notSent.reasons.badRequest.pages",
      );
    case "day_in_future":
      return t("common:errors.dayInFuture");
    case "not_reading":
      return t("reading:refused.notReading");
    case "already_finished":
      return t("reading:refused.finished");
    case "not_finished":
      return t("reading:refused.notFinished");
    case "ends_before_start":
      return change.kind === "return" || change.kind === "editLoan"
        ? t("notSent.reasons.badRequest.returnDate")
        : t("reading:refused.endsBeforeStart");
    case "copy_lent":
      return change.kind === "remove"
        ? t("notSent.reasons.removeLent", { count: change.count })
        : t("notSent.reasons.copy_lent");
    case "due_before_start":
    case "reading_changed":
    case "conflict":
    case "demo_locked":
    case "depends_on_refused":
      return t(`notSent.reasons.${code}`);
    case "id_taken":
      return t("notSent.reasons.conflict");
    case "not_found":
      return t(
        change.kind === "lend" || change.kind === "moveCopy"
          ? "notSent.reasons.notFound.copy"
          : change.kind === "return" || change.kind === "editLoan"
            ? "notSent.reasons.notFound.loan"
            : "notSent.reasons.notFound.book",
      );
    case "bad_request":
      return t(
        change.kind === "progress"
          ? "notSent.reasons.badRequest.pages"
          : change.kind === "lend" || change.kind === "editLoan"
            ? "notSent.reasons.badRequest.person"
            : change.kind === "return"
              ? "notSent.reasons.badRequest.returnDate"
              : change.kind === "moveCopy"
                ? "notSent.reasons.badRequest.place"
                : "notSent.reasons.badRequest.other",
      );
    default:
      return t("notSent.reasons.other", { code });
  }
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 12 },
    intro: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    heading: {
      marginTop: 8,
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    card: {
      paddingVertical: 14,
      paddingHorizontal: 16,
      gap: 8,
    },
    details: { gap: 2 },
    title: {
      ...titleFont,
      fontSize: 17,
      lineHeight: 22,
      color: colors.ink,
    },
    attempt: { fontSize: 15, lineHeight: 20, color: colors.ink },
    made: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    detailLabel: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    detailValue: { fontSize: 15, lineHeight: 20, color: colors.ink },
    reason: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
    actions: { flexDirection: "row", justifyContent: "flex-end", gap: 24 },
    action: { paddingVertical: 4 },
    pressed: { opacity: 0.5 },
    tryAgainLabel: { fontSize: 15, fontWeight: "600", color: colors.accent },
    discardLabel: { fontSize: 15, fontWeight: "600", color: colors.danger },
  }),
);
