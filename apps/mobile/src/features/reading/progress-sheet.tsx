import {
  audiobookOnly,
  clock,
  outrankedBy,
  percent,
  toIsoDate,
} from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { getBook } from "../../data/library.ts";
import {
  isRemovableEntry,
  logProgress,
  removeProgress,
} from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import {
  Field,
  PrimaryButton,
  RowButton,
  SecondaryButton,
} from "../shell/form-controls.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { ProgressBar } from "./book-reading.tsx";
import { canSaveProgress, beyondEnd as pastEnd } from "./progress-form.ts";
import { useReadingRefusal } from "./refusal.ts";
import { TimeFields } from "./time-fields.tsx";
import { useFinish } from "./use-finish.ts";

/**
 * Follows the web's progress dialog: the last page finishes the book too,
 * and the read-through's entries are listed so that a wrong one can be
 * removed, also offline.
 */
export function ProgressSheet() {
  const styles = useThemed(themedStyles);
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { t } = useTranslation(["reading", "common"]);
  const format = useFormat();
  const refusalMessage = useReadingRefusal();
  const finish = useFinish();
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId));
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
  const entries = current?.entries ?? [];
  // Until a pull, the final entry of a finish has an id only this phone knows.
  const removable = useLocalData(
    (db) =>
      new Set(
        (getMyReading(db, userId, bookId)?.current?.entries ?? [])
          .filter((entry) => isRemovableEntry(db, userId, entry.id))
          .map((entry) => entry.id),
      ),
  );
  // As it was when the sheet opened, so saving does not change what it says.
  const [lastPage] = useState(current?.page ?? null);
  const [lastTime] = useState(current?.time ?? null);
  const [unit, setUnit] = useState<"page" | "time">(
    lastTime === null ? "page" : "time",
  );
  const [newTime, setNewTime] = useState(lastTime);
  const [newPage, setNewPage] = useState(
    lastPage === null ? "" : String(lastPage),
  );
  const [totalPages, setTotalPages] = useState("");
  const [date, setDate] = useState(() => toIsoDate(new Date()));
  const [refusal, setRefusal] = useState<string | null>(null);
  if (!book) return null;

  const pageCount = book.pageCount ?? (Number(totalPages) || undefined);
  const added = book.pageCount ? undefined : pageCount;
  const reached = Number(newPage);
  const since = reached - (lastPage ?? 0);
  const { duration } = book;
  // With nothing but the audiobook there are no pages to choose.
  const timeOnly = audiobookOnly(book);
  const inTime = duration !== null && (timeOnly || unit === "time");
  const beyondEnd = inTime && pastEnd(newTime, duration);
  const beyondLastPage =
    !inTime && !!book.pageCount && newPage !== "" && reached > book.pageCount;
  const canSave = inTime
    ? canSaveProgress({ inTime, time: newTime, duration })
    : canSaveProgress({ inTime, page: newPage });

  const save = (mode: "save" | "finish") => {
    const refused =
      mode === "finish"
        ? finish(book, current ? { status: current.status } : null, {
            date,
            pageCount: added,
          })
        : saveChange((db, actor) =>
            inTime
              ? logProgress(db, actor, { bookId, date, time: newTime ?? 0 })
              : logProgress(db, actor, {
                  bookId,
                  date,
                  page: reached,
                  pageCount: added,
                }),
          );
    if (refused) setRefusal(refusalMessage(refused, pageCount, duration));
    else router.back();
  };

  const remove = (progressId: string) => {
    const refused = saveChange((db, actor) =>
      removeProgress(db, actor, { bookId, progressId }),
    );
    setRefusal(refused ? refusalMessage(refused, pageCount, duration) : null);
  };

  const placeOf = (entry: { page: number | null; time: number | null }) =>
    entry.time !== null
      ? duration
        ? t("timeOf", { time: clock(entry.time), total: clock(duration) })
        : clock(entry.time)
      : book.pageCount
        ? t("pageOf", { page: entry.page, total: book.pageCount })
        : t("page", { page: entry.page });

  // A lower page than one already logged that day saves, but does not count.
  const outranked =
    !beyondEnd &&
    !beyondLastPage &&
    (inTime ? newTime !== null : newPage !== "")
      ? outrankedBy(
          entries,
          {
            date,
            page: inTime ? null : reached,
            time: inTime ? newTime : null,
          },
          { pageCount: pageCount ?? null, duration },
        )
      : undefined;

  return (
    <SheetContent
      title={t("progress.title")}
      subtitle={book.title}
      footer={
        <>
          <RefusalText
            message={
              beyondEnd
                ? t("refused.beyondEnd", { total: format.length(duration) })
                : beyondLastPage
                  ? t("progress.beyondLastPage", { count: book.pageCount })
                  : refusal
            }
          />
          <PrimaryButton
            label={t("common:form.save")}
            disabled={!canSave || beyondLastPage}
            onPress={() => save("save")}
          />
          <SecondaryButton
            label={t("progress.finished")}
            onPress={() => save("finish")}
          />
        </>
      }
    >
      {duration !== null && !timeOnly && (
        <SegmentedControl
          label={t("progress.unit")}
          value={unit}
          options={[
            { value: "page", label: t("progress.unitPage") },
            { value: "time", label: t("progress.unitTime") },
          ]}
          onChange={setUnit}
        />
      )}
      {inTime ? (
        <View style={styles.timeLine}>
          <TimeFields
            label={t("progress.time")}
            value={newTime}
            onChange={setNewTime}
            withSeconds
            large
            autoFocus
          />
          <Text style={styles.of}>
            {t("progress.of", { total: clock(duration) })}
          </Text>
        </View>
      ) : (
        <View style={styles.pageGroup}>
          <Text style={styles.label}>{t("progress.page")}</Text>
          <View style={styles.pageLine}>
            <TextInput
              accessibilityLabel={t("progress.page")}
              value={newPage}
              onChangeText={setNewPage}
              keyboardType="number-pad"
              maxLength={6}
              selectTextOnFocus
              autoFocus
              style={styles.pageInput}
            />
            {book.pageCount ? (
              <Text style={styles.of}>
                {t("progress.of", { total: book.pageCount })}
              </Text>
            ) : null}
          </View>
        </View>
      )}
      {inTime || book.pageCount ? null : (
        <Field
          label={t("progress.totalPages")}
          hint={t("progress.totalPagesHint")}
          value={totalPages}
          onChangeText={setTotalPages}
          keyboardType="number-pad"
          maxLength={6}
        />
      )}
      {inTime && newTime !== null && !beyondEnd ? (
        <View style={styles.progress}>
          <ProgressBar value={percent(newTime, duration)} />
          <Text style={styles.progressText}>
            {t("progress.percent", { percent: percent(newTime, duration) })}
            {lastTime !== null &&
              newTime > lastTime &&
              ` · ${t("progress.sinceTime", { amount: format.length(newTime - lastTime) })}`}
          </Text>
        </View>
      ) : null}
      {!inTime && pageCount && newPage !== "" && !beyondLastPage ? (
        <View style={styles.progress}>
          <ProgressBar value={percent(reached, pageCount)} />
          <Text style={styles.progressText}>
            {t("progress.percent", { percent: percent(reached, pageCount) })}
            {lastPage !== null &&
              since > 0 &&
              ` · ${t("progress.since", { count: since })}`}
          </Text>
        </View>
      ) : null}
      <DateField
        label={t("progress.date")}
        value={date}
        onChange={setDate}
        maximumDate={toIsoDate(new Date())}
      />
      {outranked ? (
        <Text style={styles.progressText}>
          {t("progress.outranked", {
            place: placeOf(outranked),
            date: format.day(outranked.date),
          })}
        </Text>
      ) : null}
      {entries.length > 0 ? (
        <View style={styles.entries}>
          <Text style={styles.label} accessibilityRole="header">
            {t("progress.entries")}
          </Text>
          <Text style={styles.progressText}>{t("progress.entriesHint")}</Text>
          <View style={styles.entryList}>
            {entries.map((entry, index) => {
              const place = placeOf(entry);
              const day = format.day(entry.date);
              return (
                <View
                  key={entry.id}
                  style={[styles.entry, index > 0 && styles.entryDivided]}
                >
                  <View style={styles.entryText}>
                    <Text style={styles.entryPlace}>{place}</Text>
                    <Text style={styles.progressText}>{day}</Text>
                  </View>
                  {removable.has(entry.id) ? (
                    <RowButton
                      label={t("progress.remove")}
                      accessibilityLabel={t("progress.removeEntry", {
                        place,
                        date: day,
                      })}
                      onPress={() => remove(entry.id)}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    pageGroup: { gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    pageLine: { flexDirection: "row", alignItems: "baseline", gap: 12 },
    // The length moves below the fields on a narrow phone.
    timeLine: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      columnGap: 12,
      rowGap: 8,
    },
    pageInput: {
      width: 132,
      height: 64,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 12,
      backgroundColor: colors.surface,
      fontFamily: fonts.title,
      fontSize: 36,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    of: { fontSize: 18, lineHeight: 24, color: colors.inkMuted },
    progress: { gap: 8 },
    progressText: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    entries: { gap: 8 },
    entryList: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    entry: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    entryDivided: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    entryText: { flexShrink: 1 },
    entryPlace: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
  }),
);
