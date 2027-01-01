import {
  actionTimes,
  fromIsoDate,
  loanChanges,
  maxLoanNote,
  moreTime,
  moreTimeWeeks,
  sinceChange,
  toIsoDate,
} from "@hootshelf/core";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { useFocusEffect } from "expo-router";
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { type LoanItem, listLoans } from "../../data/loans.ts";
import {
  editLoan,
  type RefusalCode,
  reopenLoan,
  returnLoan,
} from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { calendarTint } from "../../theme.ts";
import { themed, useColors, useIsDark, useThemed } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { type PersonChoice, PersonPicker } from "../contacts/person-picker.tsx";
import type { CardBox } from "../people/open-loans.ts";
import { DateChip } from "../shell/date-chip.tsx";
import { FactLine } from "../shell/fact-line.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { whenInterrupted } from "../shell/while-active.ts";
import { saveChange } from "../sync/save-change.ts";
import { choseDay, endChoice, holdCard } from "./due-choice.ts";
import { ReminderNote } from "./due-day-field.tsx";
import { createOpenField, type LoanField, noteChange } from "./loan-actions.ts";
import { useLoanRefusal } from "./refusal.ts";
import { offerLoanReminders, useRemindersState } from "./reminders.ts";

const fields = createOpenField();

const cardKey = (box: CardBox, loanId: string) => `${box}:${loanId}`;

export const openLoanField = (box: CardBox, loanId: string, field: LoanField) =>
  fields.open(cardKey(box, loanId), field);

export const closeLoanField = (box: CardBox, loanId: string) =>
  fields.close(cardKey(box, loanId));

/** The field unfolded in this card, or null. */
export function useOpenLoanField(box: CardBox, loanId: string) {
  const open = useSyncExternalStore(fields.subscribe, fields.view);
  return open?.card === cardKey(box, loanId) ? open.field : null;
}

/** The loan whose field was open in `box` when the page appeared. */
export function useFirstOpenLoan(box: CardBox) {
  const [first] = useState(() => {
    const [at, loanId] = fields.view()?.card.split(":") ?? [];
    return at === box ? loanId : undefined;
  });
  return first;
}

/** Closes the field when its page is left; what was typed is saved then. */
function useCloseOnLeave(card: string, field: LoanField | null) {
  useFocusEffect(
    useCallback(
      () => () => {
        if (field) fields.close(card, field);
      },
      [card, field],
    ),
  );
}

type Change = Omit<Parameters<typeof editLoan>[2], "loanId">;

/** Saves what changed of a loan, and asks about reminders for a new due day. */
function saveLoan(loanId: string, change: Change) {
  const refused = saveChange((db, actor) =>
    editLoan(db, actor, { loanId, ...change }),
  );
  if (!refused && change.dueOn) void offerLoanReminders(change.dueOn);
  return refused;
}

/** The day a loan is due, on its card. */
export function DueChip({ loan, box }: { loan: LoanItem; box: CardBox }) {
  const { t } = useTranslation(["phone-people", "loans"]);
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("edit");
  const reminders = useRemindersState();
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const [isPicked, setPicked] = useState(false);
  const isOpen = useRef(false);
  const loanId = loan.id;
  useFocusEffect(useCallback(() => () => endChoice(loanId, false), [loanId]));
  const date = loan.dueOn && format.shortDay(loan.dueOn, today);
  return (
    <>
      <DateChip
        value={loan.dueOn}
        label={
          date
            ? t(
                loan.direction === "lent"
                  ? "loans:card.dueBack"
                  : "loans:card.goesBack",
                {
                  date,
                },
              )
            : t("loans:lend.noDueOn")
        }
        about={loan.book.title}
        asLine
        days={moreTimeWeeks.map((weeks) => ({
          label: t("loans:lend.weeks", { count: weeks }),
          day: moreTime(today, null, weeks),
        }))}
        min={loan.startedOn}
        unknown={loan.dueOn ? t("loans:lend.removeDueOn") : false}
        onOpenChange={(open) => {
          isOpen.current = open;
          if (open) holdCard(box, loan);
          else endChoice(loanId);
        }}
        save={(dueOn) => {
          if (dueOn === loan.dueOn) return null;
          holdCard(box, loan);
          const refused = saveLoan(loanId, { dueOn });
          setRefusal(refused);
          setPicked(!refused);
          if (!refused) choseDay(loanId, dueOn);
          if (!isOpen.current) endChoice(loanId);
          return null;
        }}
      />
      {refusal && (
        <View style={styles.wide}>
          <RefusalText message={refusalMessage(refusal)} />
        </View>
      )}
      {isPicked &&
        loan.dueOn &&
        (reminders === "off" || reminders === "blocked") && (
          <View style={styles.wide}>
            <ReminderNote dueOn={loan.dueOn} />
          </View>
        )}
    </>
  );
}

/** Saves what was typed when the field goes, and when the app leaves the front. */
function useSaveOnLeave(save: () => void) {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const stop = whenInterrupted(() => latest.current());
    return () => {
      stop();
      latest.current();
    };
  }, []);
  return latest;
}

/** The note of a loan: a line that becomes a field. */
export function LoanNote({ loan, box }: { loan: LoanItem; box: CardBox }) {
  const { t } = useTranslation("loans");
  const open = useOpenLoanField(box, loan.id) === "note";
  if (open) return <NoteField loan={loan} box={box} />;
  const words = loan.note
    ? t("card.note", { note: loan.note })
    : t("lend.addNote");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${words}, ${loan.book.title}`}
      onPress={() => openLoanField(box, loan.id, "note")}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <FactLine symbol="note.text" text={words} isMissing={!loan.note} />
    </Pressable>
  );
}

function NoteField({ loan, box }: { loan: LoanItem; box: CardBox }) {
  const themedStyle = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("loans");
  const refusalMessage = useLoanRefusal("edit");
  // Only what was typed since is saved, not what a pull brought meanwhile.
  const [opened] = useState(loan);
  const [note, setNote] = useState(opened.note ?? "");
  const stored = useRef(opened.note);
  const save = () => {
    const change = noteChange(stored.current, note);
    if (change === undefined) return;
    stored.current = change;
    const refused = saveLoan(opened.id, { note: change });
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    }
  };
  const latestSave = useSaveOnLeave(save);
  const card = cardKey(box, loan.id);
  const [takesFocus] = useState(() => fields.takeFocus(card));
  useCloseOnLeave(card, "note");
  return (
    <FactLine symbol="note.text">
      <TextInput
        accessibilityLabel={t("edit.note")}
        placeholder={t("edit.note")}
        placeholderTextColor={colors.inkMuted}
        value={note}
        onChangeText={setNote}
        onBlur={() => {
          latestSave.current();
          fields.close(card, "note");
        }}
        maxLength={maxLoanNote}
        multiline
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        autoFocus={takesFocus}
        style={themedStyle.field}
      />
    </FactLine>
  );
}

/** The field that "…" unfolds below a loan card. */
export function LoanDetails({
  loan,
  box,
  open,
  onLayout,
}: {
  loan: LoanItem;
  box: CardBox;
  open: Exclude<LoanField, "note"> | null;
  onLayout?: ComponentProps<typeof View>["onLayout"];
}) {
  const card = cardKey(box, loan.id);
  useCloseOnLeave(card, open);
  const close = () => open && fields.close(card, open);
  if (!open) return null;
  const isDay = open === "since" || open === "returned";
  if (isDay && process.env.EXPO_OS === "android") {
    return <DayDialog key={open} loan={loan} field={open} onClose={close} />;
  }
  return (
    <Animated.View
      // A field of another kind starts afresh.
      key={open}
      entering={FadeIn.duration(200)}
      onLayout={onLayout}
      style={styles.details}
    >
      {isDay ? (
        <DayCalendar loan={loan} field={open} onClose={close} />
      ) : (
        <PersonField loan={loan} box={box} />
      )}
    </Animated.View>
  );
}

/** Whether nothing else was chosen for these days since. */
const stillHas = (
  loanId: string,
  days: { startedOn: string; dueOn?: string },
) =>
  (["lent", "borrowed", "returned"] as const)
    .flatMap((list) => listLoans(localDb, list).items)
    .some(
      (item) =>
        item.id === loanId &&
        item.startedOn === days.startedOn &&
        item.dueOn === days.dueOn,
    );

/** Saves another first day, and offers back what it did to the due day. */
function useSaveSince(loan: LoanItem) {
  const { t } = useTranslation("loans");
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("edit");
  const refuse = (code: RefusalCode) =>
    showSnackbar({ message: refusalMessage(code), tone: "error" });

  // The due day moved without being asked for: said, with a way back.
  const offerBack = (
    moved: string,
    change: { startedOn: string; dueOn?: string },
  ) => {
    const { id, startedOn, dueOn } = loan;
    showSnackbar({
      message: t("card.dueMoved", { date: format.shortDay(moved, today) }),
      action: {
        label: t("return.undo"),
        onPress: () => {
          if (!stillHas(id, change)) return;
          const refused = saveLoan(id, { startedOn, dueOn });
          if (refused) refuse(refused);
        },
      },
      undoMs: actionTimes.undo,
    });
  };

  return (day: string) => {
    const change = sinceChange(loan, day);
    const refused = saveLoan(loan.id, change);
    if (refused) refuse(refused);
    else if (change.dueOn) offerBack(change.dueOn, change);
  };
}

function PersonField({ loan, box }: { loan: LoanItem; box: CardBox }) {
  const { t } = useTranslation(["contacts", "common"]);
  const refusalMessage = useLoanRefusal("edit");
  const [person, setPerson] = useState<PersonChoice>({ id: loan.contact.id });
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  // A name typed and not saved yet. Leaving drops it: half a name is no person.
  const typed = useRef<PersonChoice | null>(null);
  const save = (chosen: PersonChoice) => {
    typed.current = null;
    const { contact } = loanChanges(loan, { ...loan, contact: chosen });
    const refused = contact ? saveLoan(loan.id, { contact }) : null;
    setRefusal(refused);
    // Not a field that was opened in its place meanwhile.
    if (!refused) fields.close(cardKey(box, loan.id), "person");
  };
  const finish = () => {
    if (typed.current) save(typed.current);
    else fields.close(cardKey(box, loan.id), "person");
  };
  return (
    <View style={styles.stretch}>
      <PersonPicker
        label={t("picker.label")}
        value={person}
        onChange={(chosen) => {
          setPerson(chosen);
          // A face is a choice made; a name is still being typed.
          if ("id" in chosen) return save(chosen);
          typed.current = chosen.name.trim() ? chosen : null;
        }}
        onSubmit={finish}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
      <TextButton label={t("common:form.done")} onPress={finish} />
    </View>
  );
}

/** Gives a book back on another day, or corrects the day it came back. */
function useSaveReturned(loan: LoanItem) {
  const { t } = useTranslation("loans");
  const refusalMessage = useLoanRefusal("return");
  const refuse = (code: RefusalCode) =>
    showSnackbar({ message: refusalMessage(code), tone: "error" });
  const loanId = loan.id;

  const giveBack = (day: string) => {
    const refused = saveChange((db, actor) =>
      returnLoan(db, actor, { loanId, endedOn: day }),
    );
    if (refused) return refuse(refused);
    showSnackbar({
      message: t("return.done"),
      action: {
        label: t("return.undo"),
        onPress: () => {
          const undone = saveChange((db, actor) =>
            reopenLoan(db, actor, { loanId, endedOn: day }),
          );
          if (undone) refuse(undone);
        },
      },
      undoMs: actionTimes.undo,
    });
  };

  return (day: string) => {
    if (loan.endedOn === null) return giveBack(day);
    const refused = saveLoan(loanId, { endedOn: day });
    if (refused) refuse(refused);
  };
}

type DayFieldProps = {
  loan: LoanItem;
  field: "since" | "returned";
  onClose: () => void;
};

/** The system's picker for the day a loan began or ended. */
function useLoanDay({ loan, field, onClose }: DayFieldProps) {
  const today = useToday();
  const saveSince = useSaveSince(loan);
  const saveReturned = useSaveReturned(loan);
  const isSince = field === "since";
  const value = isSince ? loan.startedOn : loan.endedOn;
  return {
    mode: "date" as const,
    value: fromIsoDate(value ?? today),
    minimumDate: isSince ? undefined : fromIsoDate(loan.startedOn),
    maximumDate: fromIsoDate((isSince && loan.endedOn) || today),
    onValueChange: (_: unknown, date: Date) => {
      const day = toIsoDate(date);
      onClose();
      if (day !== value) (isSince ? saveSince : saveReturned)(day);
    },
  };
}

/** Unfolded already: whoever chose the day in the menu wants to pick one. */
function DayCalendar(props: DayFieldProps) {
  const themedStyle = useThemed(themedStyles);
  const { t, i18n } = useTranslation(["loans", "common"]);
  const isDark = useIsDark();
  const picker = useLoanDay(props);
  return (
    <>
      <Text style={themedStyle.question}>
        {t(props.field === "since" ? "edit.startedOn" : "edit.endedOn")}
      </Text>
      <DateTimePicker
        {...picker}
        display="inline"
        locale={i18n.resolvedLanguage}
        accentColor={calendarTint(isDark)}
        style={styles.calendar}
      />
      <TextButton label={t("common:form.cancel")} onPress={props.onClose} />
    </>
  );
}

/** Android asks in a dialog of its own, so nothing unfolds in the card. */
function DayDialog(props: DayFieldProps) {
  const picker = useLoanDay(props);
  const latest = useRef({ ...picker, onDismiss: props.onClose });
  latest.current = { ...picker, onDismiss: props.onClose };
  useEffect(() => {
    void DateTimePickerAndroid.open({
      ...latest.current,
      onValueChange: (event, date) => latest.current.onValueChange(event, date),
      onDismiss: () => latest.current.onDismiss(),
    });
  }, []);
  return null;
}

const styles = StyleSheet.create({
  wide: { width: "100%" },
  pressed: { opacity: 0.5 },
  details: { alignSelf: "stretch", gap: 8 },
  // Only as wide as it is, and so in the middle.
  calendar: { alignSelf: "center" },
  stretch: { alignSelf: "stretch", gap: 8 },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    question: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    field: {
      flex: 1,
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      fontSize: 16,
      color: colors.ink,
    },
  }),
);
