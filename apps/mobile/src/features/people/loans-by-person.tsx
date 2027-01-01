import { formatPath } from "@hootshelf/core";
import { router } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { LoanItem } from "../../data/loans.ts";
import type { PersonLoans } from "../../data/people.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { BookCover } from "../books/book-cover.tsx";
import { heldLoan } from "../loans/delete-loan.ts";
import { openLoan } from "../loans/loan-sheet.tsx";
import { useReturnLoan } from "../loans/return-button.tsx";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { useCard } from "../shell/card.ts";
import { Chevron } from "../shell/chevron.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { Avatar } from "./avatar.tsx";
import { Folding } from "./folding.tsx";
import { type CardBox, keptLoans, useKeptLoans } from "./open-loans.ts";

/**
 * A card for each person with a short row for each book, from `useOpenLoans`
 * for the same `box`. A row opens its loan. Given back it keeps its place while
 * "Undo" is on offer, and then folds away.
 */
export function LoansByPerson({
  people,
  box,
}: {
  people: PersonLoans[];
  box: CardBox;
}) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const waiting = useWaitingIds().loans;
  const { folding } = useKeptLoans(box);
  return (
    // While a row folds away the others move up, maybe under a finger that was
    // meant for its "Undo".
    <View pointerEvents={folding.size === 0 ? "auto" : "none"}>
      {people.map(({ person, loans }) => (
        <Folding
          key={person.id}
          folds={loans.every(({ loan }) => folding.has(loan.id))}
        >
          <View style={styles.place}>
            <View style={[card, styles.card]}>
              {box !== "person" && (
                <PersonHead person={person} loans={loans} box={box} />
              )}
              {loans.map(({ loan, daysLate }, index) => (
                <LoanRow
                  key={loan.id}
                  loan={loan}
                  daysLate={daysLate}
                  box={box}
                  waiting={waiting.has(loan.id)}
                  isFirst={index === 0}
                />
              ))}
            </View>
          </View>
        </Folding>
      ))}
    </View>
  );
}

/** Who it is, and on People how many books; a press opens the person's page. */
function PersonHead({ person, loans, box }: PersonLoans & { box: CardBox }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("phone-people");
  const countOf = (direction: LoanItem["direction"]) =>
    loans.filter(
      ({ loan }) => loan.direction === direction && loan.endedOn === null,
    ).length;
  const lent = countOf("lent");
  const borrowed = countOf("borrowed");
  // The bell shows only those that are late, not all the person has.
  const counts =
    box === "people"
      ? [
          lent > 0 && t("person.has", { count: lent }),
          borrowed > 0 && t("person.lentYou", { count: borrowed }),
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[person.name, counts].filter(Boolean).join(", ")}
      onPress={() => {
        // The bell's sheet closes first.
        if (box === "today") router.back();
        router.push({
          pathname: "/people/contacts/[id]",
          params: { id: person.id },
        });
      }}
      style={({ pressed }) => [styles.head, pressed && styles.pressed]}
    >
      <Avatar person={person} size={28} />
      <Text style={styles.headText}>
        <Text style={styles.name}>{person.name}</Text>
        {counts !== "" && `  ${counts}`}
      </Text>
      <Chevron direction="right" />
    </Pressable>
  );
}

/** The one thing worth saying about a loan in its row. */
function useLine(loan: LoanItem, daysLate: number) {
  const { t } = useTranslation(["phone-people", "loans"]);
  const format = useFormat();
  const today = useToday();
  const isLent = loan.direction === "lent";
  if (loan.endedOn) {
    if (!isLent) return t("card.hasItAgain", { name: loan.contact.name });
    const path = loan.copy?.locationPath ?? [];
    return path.length > 0
      ? t("card.itsPlace", { place: formatPath(path) })
      : t("card.noPlace");
  }
  if (daysLate > 0) return t("card.late", { count: daysLate });
  if (loan.dueOn) {
    return t(isLent ? "loans:card.dueBack" : "loans:card.goesBack", {
      date: format.shortDay(loan.dueOn, today),
    });
  }
  return loan.startedOn === today
    ? t("card.sinceToday")
    : t("loans:card.since", { date: format.shortDay(loan.startedOn, today) });
}

function LoanRow({
  loan,
  daysLate,
  box,
  waiting,
  isFirst,
}: {
  loan: LoanItem;
  daysLate: number;
  box: CardBox;
  /** Whether a change of the loan waits to be sent. */
  waiting: boolean;
  isFirst: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "sync"]);
  const isStacked = useWindowDimensions().fontScale > largeTextScale;
  const book = useRef<HostInstance>(null);
  const line = useLine(loan, daysLate);
  const kept = keptLoans[box];
  const { folding } = useKeptLoans(box);
  const action = useReturnLoan({
    loan,
    onReturned: () => kept.keep(loan.id),
    onTakenBack: () => kept.release(loan.id),
    onOver: () => kept.fold(loan.id),
  });
  const isBack = loan.endedOn !== null;
  const isLent = loan.direction === "lent";
  const isLate = daysLate > 0 && !isBack;
  // A row given back keeps its height, which a mark coming up would change.
  const isMarked = waiting && !isBack;
  const { title } = loan.book;
  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("deleted", { title })}
      nameRef={book}
      slimStyle={styles.slim}
    >
      <Folding folds={folding.has(loan.id)}>
        <View style={styles.row}>
          <Pressable
            ref={book}
            accessibilityRole="button"
            accessibilityLabel={[
              title,
              line,
              loan.note,
              isMarked && t("sync:waitingMark"),
            ]
              .filter(Boolean)
              .join(", ")}
            onPress={() => openLoan(loan.id, box)}
            style={({ pressed }) => [styles.book, pressed && styles.pressed]}
          >
            <BookCover
              id={loan.book.id}
              title={title}
              authors={loan.book.authors}
              thumbnailUrl={loan.book.thumbnailUrl}
              size="spine"
              width={coverWidth}
            />
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={2}>
                {title}
              </Text>
              <Text style={styles.line} numberOfLines={2}>
                <Text style={isLate && styles.late}>{line}</Text>
                {loan.note !== null && ` · ${loan.note}`}
              </Text>
              {isMarked && <WaitingMark />}
            </View>
          </Pressable>
          <View style={isStacked && styles.below}>
            <ActionButton
              action={action}
              words={{
                idle: t(isLent ? "itsBack" : "givenBack"),
                done: t("returned"),
              }}
              about={title}
              variant={isLate && isLent ? "primary" : "secondary"}
            />
          </View>
          <ActionReason action={action} />
          {!isFirst && <View style={styles.rule} />}
        </View>
      </Folding>
    </HeldRow>
  );
}

const coverWidth = 36;
const besideCover = 14 + coverWidth + 12;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    // Half of it above and below, so that nothing jumps when one folds away.
    place: { paddingVertical: 6 },
    card: { overflow: "hidden" },
    pressed: { opacity: 0.6 },
    head: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    headText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 21,
      color: colors.inkMuted,
    },
    name: { fontSize: 16, fontWeight: "600", color: colors.ink },
    slim: { paddingHorizontal: 14, paddingVertical: 8 },
    row: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 10,
      rowGap: 6,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    rule: {
      position: "absolute",
      top: 0,
      right: 0,
      left: besideCover,
      height: 1,
      backgroundColor: colors.border,
    },
    book: {
      flexGrow: 1,
      flexBasis: 170,
      flexShrink: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    text: { flex: 1 },
    title: {
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "600",
      color: colors.ink,
    },
    line: { fontSize: 14, lineHeight: 19, color: colors.inkMuted },
    late: { fontWeight: "600", color: colors.danger },
    below: { width: "100%", alignItems: "flex-start", paddingLeft: 48 },
  }),
);
