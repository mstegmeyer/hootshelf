import {
  daysBetween,
  dueWeeks,
  fromIsoDate,
  isOverdue,
  maxLoanNote,
  moreTime,
  moreTimeSteps,
  sinceChange,
  toIsoDate,
} from "@hootshelf/core";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { router, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { findLoan, type LoanItem } from "../../data/loans.ts";
import { editLoan, reopenLoan, returnLoan } from "../../data/queue.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { BookCover } from "../books/book-cover.tsx";
import { type PersonChoice, PersonPicker } from "../contacts/person-picker.tsx";
import { type CardBox, keptLoans } from "../people/open-loans.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { Calendar } from "../shell/calendar.tsx";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { feel } from "../shell/feel.ts";
import {
  PrimaryButton,
  RowButton,
  SecondaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { openFromPage } from "../shell/open-from-page.ts";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { whenInterrupted } from "../shell/while-active.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { useDeleteLoan } from "./delete-loan.ts";
import { ReminderNote } from "./due-day-field.tsx";
import { useLoanRefusal } from "./refusal.ts";
import { offerLoanReminders, useRemindersState } from "./reminders.ts";

type DayFact = "since" | "due" | "returned";
type FactName = "person" | DayFact | "note";
/** Where the loan was pressed: in a list of loans or on its book's page. */
type From = CardBox | "book";

/** Opens the sheet of a loan, with one of its facts unfolded if named. */
export const openLoan = (loanId: string, from: From, fact?: FactName) =>
  router.push({
    pathname: "/loan",
    params: { loanId, from, ...(fact && { fact }) },
  });

/** Everything about one loan, and each fact of it changed in its own line. */
export function LoanSheet() {
  const { loanId, from, fact } = useLocalSearchParams<{
    loanId: string;
    from: From;
    fact?: FactName;
  }>();
  const loan = useLocalData((db) => findLoan(db, loanId));
  // The sheet has an "Undo" of its own for a loan just given back in its row.
  useEffect(() => {
    if (from !== "book") keptLoans[from].release(loanId);
  }, [from, loanId]);
  if (!loan) return null;
  return <Loan loan={loan} from={from} unfolded={fact ?? null} />;
}

type Change = Omit<Parameters<typeof editLoan>[2], "loanId">;

function Loan({
  loan,
  from,
  unfolded,
}: {
  loan: LoanItem;
  from: From;
  unfolded: FactName | null;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["loans", "phone-people", "today", "common"]);
  const format = useFormat();
  const today = useToday();
  const reachable = useServerReachable();
  const reminders = useRemindersState();
  const editRefusal = useLoanRefusal("edit");
  const returnRefusal = useLoanRefusal("return");
  const remove = useDeleteLoan();
  const [open, setOpen] = useState(unfolded);
  const [problem, setProblem] = useState<string | null>(null);
  const [hasNewDay, setHasNewDay] = useState(false);
  const factsAt = useRef<number | null>(null);
  const { id: loanId, book, contact } = loan;
  const isLent = loan.direction === "lent";
  const isBack = loan.endedOn !== null;
  const [offersUndo] = useState(!isBack || loan.endedOn === today);

  const save = (change: Change) => {
    const refused = saveChange((db, actor) =>
      editLoan(db, actor, { loanId, ...change }),
    );
    setProblem(refused && editRefusal(refused));
    if (!refused && change.dueOn) void offerLoanReminders(change.dueOn);
    return refused === null;
  };
  const giveBack = () => {
    const refused = saveChange((db, actor) =>
      returnLoan(db, actor, { loanId, endedOn: today }),
    );
    setProblem(refused && returnRefusal(refused));
    if (refused) return;
    feel("done");
    setOpen(null);
  };
  const takeBack = () => {
    const refused = saveChange((db, actor) =>
      reopenLoan(db, actor, { loanId, endedOn: loan.endedOn ?? undefined }),
    );
    setProblem(refused && returnRefusal(refused));
    setOpen(null);
  };
  const openItsBook = (list: CardBox) => {
    router.dismiss(list === "today" ? 2 : 1);
    if (list === "person") openFromPage("people", book.id);
    else openBook(rootPath[list], book.id);
  };

  const saveDue = (dueOn: string | null) => {
    setHasNewDay(save({ dueOn }));
    setOpen(null);
  };
  const days = {
    since: {
      value: loan.startedOn,
      min: undefined,
      max: loan.endedOn ?? today,
      save: (day: string) => void save(sinceChange(loan, day)),
    },
    due: {
      value: loan.dueOn,
      min: loan.startedOn,
      max: undefined,
      save: saveDue,
    },
    returned: {
      value: loan.endedOn,
      min: loan.startedOn,
      max: today,
      save: (day: string) => void save({ endedOn: day }),
    },
  };
  const pickerOf = (fact: DayFact) => {
    const { value, min, max, save: saveDay } = days[fact];
    return {
      mode: "date" as const,
      value: fromIsoDate(value ?? today),
      minimumDate: min ? fromIsoDate(min) : undefined,
      maximumDate: max ? fromIsoDate(max) : undefined,
      onValueChange: (_: unknown, date: Date) => {
        const day = toIsoDate(date);
        setOpen(null);
        if (day !== value) saveDay(day);
      },
    };
  };
  const toggle = (fact: FactName) => setOpen(open === fact ? null : fact);
  const pickDay = (fact: "since" | "returned") => {
    // Android asks in a dialog of its own, so nothing unfolds.
    if (process.env.EXPO_OS === "android") {
      void DateTimePickerAndroid.open(pickerOf(fact));
    } else {
      toggle(fact);
    }
  };
  const dayWords = (day: string) =>
    day === today ? t("common:dayMenu.today") : format.shortDay(day, today);
  const moreDays = loan.dueOn
    ? moreTimeSteps.map((step) => ({
        label: t(step === 1 ? "today:needs.oneWeek" : "today:needs.oneMonth"),
        day: moreTime(today, loan.dueOn, step),
      }))
    : dueWeeks.map((weeks) => ({
        label: t("lend.weeks", { count: weeks }),
        day: moreTime(today, null, weeks),
      }));

  return (
    <SheetContent
      title={book.title}
      subtitle={<Standing loan={loan} />}
      // The name of somebody new is typed at the top, above the keyboard.
      inSight={open === "person" ? factsAt : undefined}
      lead={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={book.title}
          disabled={from === "book"}
          onPress={() => from !== "book" && openItsBook(from)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            thumbnailUrl={book.thumbnailUrl}
            size="small"
            width={64}
          />
        </Pressable>
      }
      footer={
        <>
          <RefusalText message={problem} />
          {!isBack && (
            <PrimaryButton
              label={t(isLent ? "itsBack" : "givenBack")}
              onPress={giveBack}
            />
          )}
          {isBack && offersUndo && (
            <SecondaryButton
              label={t("common:action.undo")}
              onPress={takeBack}
            />
          )}
          {/* On a book's page no row is there to say so and to offer "Undo". */}
          {from !== "book" && (
            <>
              <TextButton
                label={t("card.deleteEntry")}
                danger
                disabled={!reachable}
                onPress={() => {
                  remove(loan);
                  router.back();
                }}
              />
              {!reachable && <NeedsServerHint />}
            </>
          )}
        </>
      }
    >
      <View
        onLayout={({ nativeEvent }) => {
          factsAt.current = nativeEvent.layout.y;
        }}
        style={[card, styles.facts]}
      >
        <Fact
          label={t(isLent ? "sheet.lentTo" : "sheet.borrowedFrom")}
          value={contact.name}
          isOpen={open === "person"}
          onPress={() => toggle("person")}
        >
          <PersonField
            loan={loan}
            save={(chosen) => save({ contact: chosen })}
            onClose={() => setOpen(null)}
          />
        </Fact>
        <Fact
          label={t("sheet.since")}
          value={dayWords(loan.startedOn)}
          isOpen={open === "since"}
          onPress={() => pickDay("since")}
        >
          <Calendar {...pickerOf("since")} />
        </Fact>
        {loan.endedOn === null ? (
          <Fact
            label={t("edit.dueOn")}
            value={loan.dueOn ? dayWords(loan.dueOn) : t("lend.pickDay")}
            isMissing={!loan.dueOn}
            isOpen={open === "due"}
            onPress={() => toggle("due")}
          >
            <View style={styles.choices}>
              {moreDays.map(({ label, day }) => (
                <RowButton
                  key={label}
                  label={label}
                  onPress={() => saveDue(day)}
                />
              ))}
              {process.env.EXPO_OS === "android" && (
                <RowButton
                  label={t("lend.pickDay")}
                  onPress={() =>
                    void DateTimePickerAndroid.open(pickerOf("due"))
                  }
                />
              )}
              {loan.dueOn && (
                <RowButton
                  label={t("lend.removeDueOn")}
                  onPress={() => saveDue(null)}
                />
              )}
            </View>
            {process.env.EXPO_OS !== "android" && (
              <Calendar {...pickerOf("due")} />
            )}
          </Fact>
        ) : (
          <Fact
            label={t("returned")}
            value={dayWords(loan.endedOn)}
            isOpen={open === "returned"}
            onPress={() => pickDay("returned")}
          >
            <Calendar {...pickerOf("returned")} />
          </Fact>
        )}
        <Fact
          label={t("edit.note")}
          value={open === "note" ? "" : (loan.note ?? t("lend.addNote"))}
          isMissing={!loan.note}
          isOpen={open === "note"}
          onPress={() => toggle("note")}
        >
          <NoteField
            note={loan.note}
            save={(note) => void save({ note })}
            onClose={() => setOpen((now) => (now === "note" ? null : now))}
          />
        </Fact>
      </View>
      {hasNewDay &&
        loan.dueOn &&
        !isBack &&
        (reminders === "off" || reminders === "blocked") && (
          <ReminderNote dueOn={loan.dueOn} />
        )}
    </SheetContent>
  );
}

/** How things stand, below the title. */
function Standing({ loan }: { loan: LoanItem }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "phone-people"]);
  const today = useToday();
  const late =
    loan.dueOn && isOverdue(loan, today) ? daysBetween(loan.dueOn, today) : 0;
  const { name } = loan.contact;
  if (loan.endedOn) return t("returned");
  if (late > 0) {
    return (
      <Text style={styles.late}>
        {t("phone-people:card.late", { count: late })}
      </Text>
    );
  }
  return t(loan.direction === "lent" ? "lend.has" : "borrowedFromName", {
    name,
  });
}

/** A line that says one thing and unfolds what changes it. */
function Fact({
  label,
  value,
  isMissing = false,
  isOpen,
  onPress,
  children,
}: {
  label: string;
  value: string;
  /** For words that offer to add what is not there yet. */
  isMissing?: boolean;
  isOpen: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.fact}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `${label}: ${value}` : label}
        accessibilityState={{ expanded: isOpen }}
        onPress={onPress}
        style={({ pressed }) => [styles.line, pressed && styles.pressed]}
      >
        <Text style={styles.label}>{label}</Text>
        <Text style={[styles.value, isMissing && styles.missing]}>{value}</Text>
        <Chevron direction={isOpen ? "up" : "down"} />
      </Pressable>
      {isOpen && (
        <Animated.View entering={FadeIn.duration(200)} style={styles.unfolded}>
          {children}
        </Animated.View>
      )}
    </View>
  );
}

function PersonField({
  loan: { contact },
  save,
  onClose,
}: {
  loan: LoanItem;
  /** Says whether it was saved. */
  save: (person: PersonChoice) => boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(["contacts", "common"]);
  // A name typed and not saved yet. Leaving drops it: half a name is no person.
  const [person, setPerson] = useState<PersonChoice>({ id: contact.id });
  const choose = (chosen: PersonChoice) => {
    const isSame = "id" in chosen && chosen.id === contact.id;
    if (isSame || save(chosen)) onClose();
  };
  const finish = () => {
    if ("name" in person && person.name.trim()) choose(person);
    else onClose();
  };
  return (
    <>
      <PersonPicker
        label={t("picker.label")}
        value={person}
        onChange={(chosen) => {
          setPerson(chosen);
          // A face is a choice made; a name is still being typed.
          if ("id" in chosen) choose(chosen);
        }}
        onSubmit={finish}
      />
      <TextButton label={t("common:form.done")} onPress={finish} />
    </>
  );
}

function NoteField({
  note,
  save,
  onClose,
}: {
  note: string | null;
  save: (note: string | null) => void;
  onClose: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("loans");
  const [typed, setTyped] = useState(note ?? "");
  const stored = useRef(note);
  const store = () => {
    const next = typed.trim() || null;
    if (next === stored.current) return;
    stored.current = next;
    save(next);
  };
  const latest = useRef(store);
  latest.current = store;
  // What was typed is saved when the field goes and when the app is left.
  useEffect(() => {
    const stop = whenInterrupted(() => latest.current());
    return () => {
      stop();
      latest.current();
    };
  }, []);
  return (
    <TextInput
      accessibilityLabel={t("edit.note")}
      placeholder={t("edit.note")}
      placeholderTextColor={colors.inkMuted}
      value={typed}
      onChangeText={setTyped}
      onBlur={onClose}
      maxLength={maxLoanNote}
      multiline
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      autoFocus
      style={styles.field}
    />
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    pressed: { opacity: 0.6 },
    late: { fontWeight: "600", color: colors.danger },
    facts: { overflow: "hidden" },
    // The first line's is above the card's edge.
    fact: {
      marginTop: -1,
      marginLeft: 16,
      paddingRight: 16,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    line: {
      minHeight: 50,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
    },
    label: { fontSize: 16, lineHeight: 22, color: colors.inkMuted },
    value: {
      flex: 1,
      fontSize: 16,
      lineHeight: 22,
      textAlign: "right",
      color: colors.ink,
    },
    missing: { fontWeight: "600", color: colors.accent },
    unfolded: { gap: 8, paddingBottom: 14 },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    field: {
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
