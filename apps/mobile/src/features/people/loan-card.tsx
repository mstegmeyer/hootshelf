import { formatPath } from "@hootshelf/core";
import { router } from "expo-router";
import { useRef, useState } from "react";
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
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { BookCover } from "../books/book-cover.tsx";
import {
  closeLoanField,
  DueChip,
  LoanDetails,
  LoanNote,
  useOpenLoanField,
} from "../loans/loan-details.tsx";
import { heldLoan, useLoanMenu, useShareReminder } from "../loans/loan-menu.ts";
import { useLoanRefusal } from "../loans/refusal.ts";
import { useReturnLoan } from "../loans/return-button.tsx";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { useCard } from "../shell/card.ts";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { FactColumn } from "../shell/fact-line.tsx";
import { RowButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { largeTextScale, ordinaryTextScale } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { openFromPage } from "../shell/open-from-page.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { WaitingMark } from "../sync/waiting-mark.tsx";
import { takeBackMoreTime, useGivenTime } from "../today/more-time.ts";
import { Avatar } from "./avatar.tsx";
import { Folding } from "./folding.tsx";
import { type CardBox, keptLoans, useKeptLoans } from "./open-loans.ts";

const avatarSize = 62;
const coverWidth = 56;
const besideAvatar = { width: avatarSize, gap: 14 };
const besideSmall = { width: 20, gap: 10 };

/** What a card says under "Lena has Dune", and after the book is back. */
function useWords(
  loan: LoanItem,
  daysLate: number,
  box: CardBox,
  hasMoreTime: boolean,
) {
  const { t } = useTranslation(["phone-people", "loans", "today"]);
  const format = useFormat();
  const today = useToday();
  const { title } = loan.book;
  const { name } = loan.contact;
  const isLent = loan.direction === "lent";
  if (loan.endedOn) {
    const path = loan.copy?.locationPath ?? [];
    return {
      heading: t("card.isBack", { title }),
      line: !isLent
        ? t("card.hasItAgain", { name })
        : path.length > 0
          ? t("card.itsPlace", { place: formatPath(path) })
          : t("card.noPlace"),
    };
  }
  const date = loan.dueOn && format.shortDay(loan.dueOn, today);
  if (hasMoreTime) {
    return {
      heading: isLent
        ? t("today:needs.hasMore", { name })
        : t("today:needs.youHaveMore"),
      line: date
        ? t("today:needs.dueBack", { title, date })
        : t("loans:lend.noDueOn"),
    };
  }
  if (box === "today") {
    return {
      heading: t(isLent ? "today:needs.stillHas" : "today:needs.youStillHave", {
        name,
        title,
      }),
      line: t("card.late", { count: daysLate }),
    };
  }
  return {
    heading: isLent
      ? t("card.has", { name, title })
      : t("card.youHave", { name, title }),
    // In time, the chip below says when it is due.
    line: daysLate > 0 ? t("card.late", { count: daysLate }) : undefined,
  };
}

/**
 * Who has which book, or whose book is here, with the button that says it is
 * back. Given back it keeps its place and its height while "Undo" is on offer,
 * and then folds away. Give it the loan's id as `key`, and the loans from
 * `useOpenLoans` for the same `box`.
 */
export function LoanCard({
  loan,
  daysLate,
  box,
  waiting = false,
}: {
  loan: LoanItem;
  daysLate: number;
  /** Where the card stands. */
  box: CardBox;
  /** Whether a change of the loan waits to be sent, from `useWaitingIds`. */
  waiting?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation([
    "loans",
    "phone-people",
    "sync",
    "today",
    "common",
  ]);
  const { fontScale } = useWindowDimensions();
  const openMenu = useLoanMenu();
  const remind = useShareReminder();
  const refusalMessage = useLoanRefusal("edit");
  const given = useGivenTime(loan.id);
  const words = useWords(loan, daysLate, box, given !== undefined);
  const isToday = box === "today";
  const person = useRef<HostInstance>(null);
  const kept = keptLoans[box];
  const { folding } = useKeptLoans(box);
  const folds = folding.has(loan.id);
  const action = useReturnLoan({
    loan,
    onReturned: () => {
      closeLoanField(box, loan.id);
      kept.keep(loan.id);
    },
    onTakenBack: () => kept.release(loan.id),
    onOver: () => kept.fold(loan.id),
  });
  const [height, setHeight] = useState({ card: 0, hasField: false });
  const [fieldHeight, setFieldHeight] = useState(0);
  // A card given back keeps the height it has without an unfolded field.
  const closedHeight =
    height.card - (height.hasField ? fieldHeight + styles.card.gap : 0);
  const open = useOpenLoanField(box, loan.id);
  const card = useCard();

  const isBack = loan.endedOn !== null;
  const isLent = loan.direction === "lent";
  const isLate = daysLate > 0;
  // On Today the words stand beside the cover, and the buttons below.
  const textBelow = fontScale > ordinaryTextScale;
  const isStacked = fontScale > largeTextScale;
  // Below each other, a basis would be the button's height.
  const half = !isStacked && styles.half;
  // A card given back keeps its height, which a mark coming up would change.
  const isMarked = waiting && !isBack;
  // The cards of Today stand in a sheet, which closes first.
  const leave = () => {
    if (isToday) router.back();
  };
  const openPerson =
    box === "person"
      ? undefined
      : () => {
          leave();
          router.push({
            pathname: "/people/contacts/[id]",
            params: { id: loan.contact.id },
          });
        };
  const openItsBook = () => {
    if (box === "person") return openFromPage("people", loan.book.id);
    leave();
    openBook(rootPath[box], loan.book.id);
  };

  const button = (
    <ActionButton
      action={action}
      words={
        isLent
          ? { idle: t("itsBack"), done: t("returned") }
          : { idle: t("givenBack"), done: t("returned") }
      }
      about={loan.book.title}
      variant={isLate && isLent ? "primary" : "secondary"}
      style={isLate && isLent && half}
    />
  );
  const label = [words.heading, words.line, isMarked && t("sync:waitingMark")]
    .filter(Boolean)
    .join(", ");
  const said = (
    <>
      <Text style={styles.heading}>{words.heading}</Text>
      {words.line !== undefined && (
        <Text style={[styles.line, isLate && !isBack && styles.late]}>
          {words.line}
        </Text>
      )}
      {isMarked && <WaitingMark />}
    </>
  );
  // A disabled button is read as dimmed, so on a person's page it is none.
  const text = openPerson ? (
    <Pressable
      ref={person}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={openPerson}
      style={({ pressed }) => [styles.text, pressed && styles.pressed]}
    >
      {said}
    </Pressable>
  ) : (
    <View
      ref={person}
      accessible
      accessibilityLabel={label}
      style={styles.text}
    >
      {said}
    </View>
  );
  // While a card folds away the others move up, maybe under a finger that was
  // meant for its "Undo".
  const takesPresses = folding.size === 0 ? "auto" : "none";

  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("deleted", { title: loan.book.title })}
      nameRef={person}
      slimStyle={styles.slim}
    >
      <Folding folds={folds}>
        <View style={styles.place}>
          <View
            onLayout={({ nativeEvent }) => {
              if (isBack) return;
              setHeight({
                card: nativeEvent.layout.height,
                hasField: open !== null && open !== "note",
              });
            }}
            style={[card, styles.card, isBack && { minHeight: closedHeight }]}
          >
            <View style={styles.pictures}>
              <Pressable
                accessible={false}
                disabled={!openPerson}
                onPress={openPerson}
              >
                <Avatar person={loan.contact} size={avatarSize} />
              </Pressable>
              <View style={styles.beside}>{!textBelow && text}</View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={loan.book.title}
                onPress={openItsBook}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <BookCover
                  id={loan.book.id}
                  title={loan.book.title}
                  authors={loan.book.authors}
                  thumbnailUrl={loan.book.thumbnailUrl}
                  size="small"
                  width={coverWidth}
                />
              </Pressable>
            </View>
            {textBelow && text}
            {/* Given back they keep their room unseen, so that "Undo" stays
                where the button was pressed. */}
            <View
              accessibilityElementsHidden={isBack}
              importantForAccessibility={
                isBack ? "no-hide-descendants" : "auto"
              }
              pointerEvents={isBack ? "none" : takesPresses}
              style={isBack && styles.unseen}
            >
              <FactColumn.Provider
                value={textBelow ? besideSmall : besideAvatar}
              >
                {/* With "Undo" on offer the card says the day itself. */}
                {given === undefined && <DueChip loan={loan} box={box} />}
                <LoanNote loan={loan} box={box} />
              </FactColumn.Provider>
            </View>
            <View pointerEvents={takesPresses} style={styles.foot}>
              <View style={[styles.buttons, isStacked && styles.stacked]}>
                {given === undefined ? (
                  button
                ) : (
                  <RowButton
                    label={t("common:action.undo")}
                    accessibilityLabel={`${t("common:action.undo")}, ${loan.book.title}`}
                    onPress={() => {
                      const refused = takeBackMoreTime(loan);
                      if (refused) {
                        const message = refusalMessage(refused);
                        showSnackbar({ message, tone: "error" });
                      }
                    }}
                  />
                )}
                {isToday && given === undefined && (
                  <View
                    accessibilityElementsHidden={isBack}
                    importantForAccessibility={
                      isBack ? "no-hide-descendants" : "auto"
                    }
                    pointerEvents={isBack ? "none" : "auto"}
                    style={isBack && styles.unseen}
                  >
                    <RowButton
                      label={t("today:needs.moreTime")}
                      accessibilityLabel={`${t("today:needs.moreTime")}, ${loan.book.title}`}
                      onPress={() =>
                        router.push({
                          pathname: "/more-time",
                          params: { loanId: loan.id },
                        })
                      }
                    />
                  </View>
                )}
                {!isToday && isLate && isLent && (
                  // Unseen it keeps its room, so that the button beside it stays
                  // as wide.
                  <View
                    accessibilityElementsHidden={isBack}
                    importantForAccessibility={
                      isBack ? "no-hide-descendants" : "auto"
                    }
                    pointerEvents={isBack ? "none" : "auto"}
                    style={[half, isBack && styles.unseen]}
                  >
                    <RowButton
                      label={t("loans:card.remind", {
                        name: loan.contact.name,
                      })}
                      accessibilityLabel={`${t("loans:card.remind", {
                        name: loan.contact.name,
                      })}, ${loan.book.title}`}
                      onPress={() => remind(loan)}
                    />
                  </View>
                )}
              </View>
              <View style={styles.more}>
                <MoreButton
                  label={t("menu.label", { title: loan.book.title })}
                  disabled={isBack}
                  onPress={() => openMenu(loan, box, daysLate)}
                />
              </View>
            </View>
            {!isBack && open !== null && open !== "note" && (
              <LoanDetails
                loan={loan}
                box={box}
                open={open}
                onLayout={({ nativeEvent }) =>
                  setFieldHeight(nativeEvent.layout.height)
                }
              />
            )}
            <ActionReason action={action} />
          </View>
        </View>
      </Folding>
    </HeldRow>
  );
}

/** Half of it above and below, so that nothing jumps when one has folded away. */
const between = 10;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    place: { paddingVertical: between / 2 },
    slim: { paddingHorizontal: 14, paddingVertical: between / 2 },
    card: { padding: 14, gap: 12 },
    pictures: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 14,
    },
    beside: { flex: 1, gap: 8 },
    text: { gap: 1 },
    pressed: { opacity: 0.7 },
    heading: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
    },
    line: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    late: { fontWeight: "600", color: colors.danger },
    foot: { flexDirection: "row", alignItems: "center", gap: 4 },
    buttons: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 },
    // The dots end where the cover does: they stand in the middle of a button.
    more: { marginRight: -12 },
    half: { flexGrow: 1, flexBasis: 130, minWidth: 130 },
    stacked: { flexDirection: "column", flexWrap: "nowrap" },
    unseen: { opacity: 0 },
  }),
);
