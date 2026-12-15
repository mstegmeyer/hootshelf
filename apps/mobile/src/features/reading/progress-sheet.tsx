import { clock, percent, toIsoDate } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  InputAccessoryView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { getBook } from "../../data/library.ts";
import {
  finishBook,
  logProgress,
  logProgressInEdition,
} from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  Field,
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from "../connect/form-controls.tsx";
import { useSession } from "../session/session.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { ProgressBar } from "./book-reading.tsx";
import { canSaveProgress, beyondEnd as pastEnd } from "./progress-form.ts";
import { useReadingRefusal } from "./refusal.ts";
import { TimeFields } from "./time-fields.tsx";

// The iPhone number pad has no return key: a bar above it saves instead.
const accessoryId = "progress-save";
const onIos = process.env.EXPO_OS === "ios";

/** Follows docs/design/AppProgress.dc.html and the web's progress dialog. */
export function ProgressSheet() {
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { t } = useTranslation(["reading", "common"]);
  const format = useFormat();
  const refusalMessage = useReadingRefusal();
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId));
  const current = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.current;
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
  const inTime = unit === "time" && duration !== null;
  const beyondEnd = inTime && pastEnd(newTime, duration);
  const beyondLastPage =
    !inTime && !!book.pageCount && newPage !== "" && reached > book.pageCount;
  const canSave = inTime
    ? canSaveProgress({ inTime, time: newTime, duration })
    : canSaveProgress({ inTime, page: newPage });

  const save = (mode: "save" | "finish" | "correct") => {
    const refused = saveChange((db, actor) => {
      if (mode === "finish") {
        return finishBook(db, actor, { bookId, date, pageCount: added });
      }
      // The typed page is the edition's page count: saved first, offline too.
      if (mode === "correct") {
        return logProgressInEdition(db, actor, { bookId, date, page: reached });
      }
      return inTime
        ? logProgress(db, actor, { bookId, date, time: newTime ?? 0 })
        : logProgress(db, actor, {
            bookId,
            date,
            page: reached,
            pageCount: added,
          });
    });
    if (refused) setRefusal(refusalMessage(refused, pageCount, duration));
    else router.back();
  };
  // The keyboard's return key saves as the Save button does, when it may.
  const submit = () => {
    if (canSave && !beyondLastPage) save("save");
  };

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
          {beyondLastPage ? (
            <TextButton
              label={t("progress.myEdition", { page: reached })}
              disabled={!canSave}
              onPress={() => save("correct")}
            />
          ) : null}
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
      {duration !== null && (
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
        <View style={styles.pageLine}>
          <TimeFields
            label={t("progress.time")}
            value={newTime}
            onChange={setNewTime}
            withSeconds
            large
            autoFocus
            onSubmit={submit}
            accessoryId={onIos ? accessoryId : undefined}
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
              returnKeyType="done"
              onSubmitEditing={submit}
              inputAccessoryViewID={onIos ? accessoryId : undefined}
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
      {!inTime && pageCount && newPage !== "" ? (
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
      <DateField label={t("progress.date")} value={date} onChange={setDate} />
      {onIos ? (
        <InputAccessoryView nativeID={accessoryId}>
          <View style={styles.accessory}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave || beyondLastPage }}
              disabled={!canSave || beyondLastPage}
              onPress={submit}
              hitSlop={8}
            >
              <Text
                style={[
                  styles.accessoryLabel,
                  (!canSave || beyondLastPage) && styles.accessoryDisabled,
                ]}
              >
                {t("common:form.save")}
              </Text>
            </Pressable>
          </View>
        </InputAccessoryView>
      ) : null}
    </SheetContent>
  );
}

const styles = StyleSheet.create({
  pageGroup: { gap: 8 },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: colors.ink,
  },
  pageLine: { flexDirection: "row", alignItems: "baseline", gap: 12 },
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
  accessory: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.sidebar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.sidebarLine,
  },
  accessoryLabel: { fontSize: 17, fontWeight: "600", color: colors.accent },
  accessoryDisabled: { color: colors.control },
  progress: { gap: 8 },
  progressText: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
});
