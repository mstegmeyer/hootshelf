import { actionTimes, loanChanges, maxLoanNote } from "@hootshelf/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { LoanItem } from "../../data/loans.ts";
import {
  editLoan,
  type RefusalCode,
  reopenLoan,
  returnLoan,
} from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { type PersonChoice, PersonPicker } from "../contacts/person-picker.tsx";
import type { CardBox } from "../people/open-loans.ts";
import { DateChip } from "../shell/date-chip.tsx";
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { whenInterrupted } from "../shell/while-active.ts";
import { saveChange } from "../sync/save-change.ts";
import {
  createOpenField,
  type LoanField,
  sinceChange,
} from "./loan-actions.ts";
import { useLoanRefusal } from "./refusal.ts";
import { offerLoanReminders } from "./reminders.ts";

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
export function DueChip({ loan }: { loan: LoanItem }) {
  const { t } = useTranslation(["phone-people", "loans"]);
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("edit");
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const date = loan.dueOn && format.shortDay(loan.dueOn, today);
  return (
    <>
      <DateChip
        value={loan.dueOn}
        label={
          date
            ? t(loan.direction === "lent" ? "card.dueBack" : "card.goesBack", {
                date,
              })
            : t("loans:lend.noDueOn")
        }
        min={loan.startedOn}
        unknown={loan.dueOn ? t("loans:lend.removeDueOn") : false}
        save={(dueOn) => {
          setRefusal(
            dueOn === loan.dueOn ? null : saveLoan(loan.id, { dueOn }),
          );
          return null;
        }}
      />
      {refusal && (
        <View style={styles.wide}>
          <RefusalText message={refusalMessage(refusal)} />
        </View>
      )}
    </>
  );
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
      accessibilityLabel={
        loan.note ? `${t("edit.note")}, ${loan.note}` : undefined
      }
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
  const saved = useRef(opened.note ?? "");
  const save = () => {
    if (note === saved.current) return;
    saved.current = note;
    const change = loanChanges(opened, { ...opened, note });
    const refused = saveLoan(opened.id, { note: change.note ?? null });
    if (refused) {
      showSnackbar({ message: refusalMessage(refused), tone: "error" });
    }
  };
  const latestSave = useRef(save);
  latestSave.current = save;
  useEffect(() => {
    const stop = whenInterrupted(() => latestSave.current());
    return () => {
      stop();
      latestSave.current();
    };
  }, []);
  return (
    <TextInput
      accessibilityLabel={t("edit.note")}
      placeholder={t("edit.note")}
      placeholderTextColor={colors.inkMuted}
      value={note}
      onChangeText={setNote}
      onBlur={() => {
        latestSave.current();
        closeLoanField(box, loan.id);
      }}
      maxLength={maxLoanNote}
      multiline
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      autoFocus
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
      <TextButton
        label={t("form.done")}
        onPress={() => closeLoanField(box, loan.id)}
      />
    </Animated.View>
  );
}

function SinceField({ loan }: { loan: LoanItem }) {
  const { t } = useTranslation("phone-people");
  const format = useFormat();
  const today = useToday();
  const refusalMessage = useLoanRefusal("edit");
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  return (
    <>
      <DateChip
        value={loan.startedOn}
        label={t("card.since", {
          date: format.shortDay(loan.startedOn, today),
        })}
        max={loan.endedOn ?? today}
        save={(day) => {
          if (day === null || day === loan.startedOn) return null;
          setRefusal(saveLoan(loan.id, sinceChange(loan, day)));
          return null;
        }}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
    </>
  );
}

function PersonField({ loan, box }: { loan: LoanItem; box: CardBox }) {
  const { t } = useTranslation(["loans", "contacts"]);
  const refusalMessage = useLoanRefusal("edit");
  const [person, setPerson] = useState<PersonChoice>({ id: loan.contact.id });
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const save = (chosen: PersonChoice) => {
    const { contact } = loanChanges(loan, { ...loan, contact: chosen });
    const refused = contact ? saveLoan(loan.id, { contact }) : null;
    setRefusal(refused);
    if (!refused) closeLoanField(box, loan.id);
  };
  return (
    <View style={styles.stretch}>
      <PersonPicker
        label={t("contacts:picker.label")}
        value={person}
        onChange={(chosen) => {
          setPerson(chosen);
          // A face is a choice made; a name is still being typed.
          if ("id" in chosen) save(chosen);
        }}
      />
      <RefusalText message={refusal && refusalMessage(refusal)} />
      {"name" in person && person.name.trim() !== "" && (
        <PrimaryButton label={t("edit.save")} onPress={() => save(person)} />
      )}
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
            ? t("phone-people:card.returnedOn", {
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
