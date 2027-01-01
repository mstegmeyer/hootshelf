import {
  actionTimes,
  loanChanges,
  maxLoanNote,
  sinceChange,
} from "@hootshelf/core";
import { useFocusEffect } from "expo-router";
import {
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
import { moreTime, moreTimeWeeks } from "../../data/today.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { type PersonChoice, PersonPicker } from "../contacts/person-picker.tsx";
import type { CardBox } from "../people/open-loans.ts";
import { DateChip } from "../shell/date-chip.tsx";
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
        atStart
        days={moreTimeWeeks.map((weeks) => ({
          label: t("loans:lend.weeks", { count: weeks }),
          day: moreTime(today, weeks),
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

/** The note of a loan: text that becomes a field. */
export function LoanNote({ loan, box }: { loan: LoanItem; box: CardBox }) {
  const themedStyle = useThemed(themedStyles);
  const { t } = useTranslation("loans");
  const open = useOpenLoanField(box, loan.id) === "note";
  if (open) return <NoteField loan={loan} box={box} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${
        loan.note ? `${t("edit.note")}, ${loan.note}` : t("lend.addNote")
      }, ${loan.book.title}`}
      onPress={() => openLoanField(box, loan.id, "note")}
      style={({ pressed }) => [styles.note, pressed && styles.pressed]}
    >
      <Text style={loan.note ? themedStyle.noteText : themedStyle.addNote}>
        {loan.note ?? t("lend.addNote")}
      </Text>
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
  );
}

/** The field that "…" unfolds below a loan card. */
export function LoanDetails({
  loan,
  box,
  open,
}: {
  loan: LoanItem;
  box: CardBox;
  open: Exclude<LoanField, "note"> | null;
}) {
  const { t } = useTranslation("common");
  useCloseOnLeave(cardKey(box, loan.id), open);
  if (!open) return null;
  return (
    <Animated.View
      // A field of another kind starts afresh, without the last one's refusal.
      key={open}
      entering={FadeIn.duration(200)}
      style={styles.details}
    >
      {open === "since" && <SinceField loan={loan} />}
      {open === "person" && <PersonField loan={loan} box={box} />}
      {open === "returned" && <ReturnedField loan={loan} box={box} />}
      {open !== "person" && (
        <TextButton
          label={t("form.done")}
          onPress={() => closeLoanField(box, loan.id)}
        />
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

function SinceField({ loan }: { loan: LoanItem }) {
  const { t } = useTranslation(["phone-people", "loans"]);
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("edit");
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);

  // The due day moved without being asked for: said, with a way back.
  const offerBack = (
    moved: string,
    change: { startedOn: string; dueOn?: string },
  ) => {
    const { id, startedOn, dueOn } = loan;
    showSnackbar({
      message: t("loans:card.dueMoved", {
        date: format.shortDay(moved, today),
      }),
      action: {
        label: t("loans:return.undo"),
        onPress: () => {
          if (!stillHas(id, change)) return;
          const refused = saveLoan(id, { startedOn, dueOn });
          if (refused) {
            showSnackbar({ message: refusalMessage(refused), tone: "error" });
          }
        },
      },
      undoMs: actionTimes.undo,
    });
  };

  return (
    <>
      <DateChip
        value={loan.startedOn}
        label={t("loans:card.since", {
          date: format.shortDay(loan.startedOn, today),
        })}
        max={loan.endedOn ?? today}
        save={(day) => {
          if (day === null || day === loan.startedOn) return null;
          const change = sinceChange(loan, day);
          const refused = saveLoan(loan.id, change);
          setRefusal(refused);
          if (!refused && change.dueOn) offerBack(change.dueOn, change);
          return null;
        }}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
    </>
  );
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

function ReturnedField({ loan, box }: { loan: LoanItem; box: CardBox }) {
  const { t } = useTranslation(["loans", "phone-people"]);
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("return");
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const { endedOn } = loan;

  const giveBack = (day: string) => {
    const loanId = loan.id;
    const refused = saveChange((db, actor) =>
      returnLoan(db, actor, { loanId, endedOn: day }),
    );
    setRefusal(refused);
    if (refused) return;
    closeLoanField(box, loanId);
    showSnackbar({
      message: t("return.done"),
      action: {
        label: t("return.undo"),
        onPress: () => {
          const undone = saveChange((db, actor) =>
            reopenLoan(db, actor, { loanId, endedOn: day }),
          );
          if (undone) {
            showSnackbar({ message: refusalMessage(undone), tone: "error" });
          }
        },
      },
      undoMs: actionTimes.undo,
    });
  };

  return (
    <>
      <DateChip
        value={endedOn}
        label={
          endedOn
            ? t("loans:card.returnedOn", {
                date: format.shortDay(endedOn, today),
              })
            : t("return.returnedOn")
        }
        min={loan.startedOn}
        max={today}
        save={(day) => {
          if (day === null) return null;
          if (endedOn === null) giveBack(day);
          else if (day !== endedOn) {
            setRefusal(saveLoan(loan.id, { endedOn: day }));
          }
          return null;
        }}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
    </>
  );
}

const styles = StyleSheet.create({
  wide: { width: "100%" },
  note: { minHeight: 44, flexShrink: 1, justifyContent: "center" },
  pressed: { opacity: 0.5 },
  details: { alignSelf: "stretch", alignItems: "center", gap: 8 },
  stretch: { alignSelf: "stretch", gap: 8 },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    noteText: { fontSize: 15, lineHeight: 20, color: colors.ink },
    addNote: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.accent,
    },
    field: {
      width: "100%",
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
