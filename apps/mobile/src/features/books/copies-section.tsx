import { formatPath } from "@hootshelf/core";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type HostInstance, Pressable, StyleSheet, Text } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { type LoanItem, listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { showShelfAt } from "../library/library-view.ts";
import { ReturnButton } from "../loans/return-button.tsx";
import { showActionMenu } from "../shell/action-menu";
import { openLibrary } from "../shell/chosen-book.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { MoreButton } from "../shell/more-button.tsx";
import { useHeld } from "../sync/held.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { FormatSymbol } from "./format-symbol.tsx";
import { useHoldCopy } from "./hold-removal.ts";
import { heldBook, heldCopy } from "./removal.ts";
import { FileLine, rowStylesThemed } from "./section.tsx";
import { StatusLine } from "./status-line.tsx";

type Copy = BookDetail["copies"][number];

/**
 * A copy: where it is or who has it, lending and returning, and in "…" moving
 * and removal, or a return on another day while it is lent.
 */
export function CopyRow({
  book,
  copy,
  reachable,
  onLeave,
}: {
  book: BookDetail;
  copy: Copy;
  reachable: boolean;
  onLeave: () => void;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "loans", "common", "sync"]);
  const format = useFormat();
  const waiting = useWaitingIds();
  const lentLoan = useLocalData(
    (db) => listLoans(db, "lent", { copyId: copy.id }).items[0],
  );
  /** Keeps the button of a return in its place while it offers "Undo". */
  const [justReturned, setJustReturned] = useState<LoanItem>();
  const loan = lentLoan ?? justReturned;
  const returned = useLocalData(
    (db) => listLoans(db, "returned", { copyId: copy.id }).items,
  );
  const pending = [lentLoan, ...returned].some(
    (loan) => loan && waiting.loans.has(loan.id),
  );
  const { heldLabel, mustStay, removeCopy } = useHoldCopy(book, onLeave);
  const stays = !lentLoan && mustStay(copy.id);
  const isBookHeld = useHeld().has(heldBook(book.id));
  const title = useRef<HostInstance>(null);
  const name = copy.format
    ? t(`copies.formats.${copy.format}`)
    : t("copies.copy");
  const whyDimmed = () => {
    if (lentLoan) return undefined;
    if (!reachable) return t("sync:needsServer");
    return stays ? t("ebook.staysMeanwhile") : undefined;
  };
  const openMenu = () =>
    showActionMenu({
      title: name,
      message: whyDimmed(),
      cancel: t("common:form.cancel"),
      actions: lentLoan
        ? [
            {
              label: t("loans:menu.returnedOn"),
              onPress: () =>
                router.push({
                  pathname: "/return",
                  params: { loanId: lentLoan.id },
                }),
            },
          ]
        : [
            {
              label: t("copies.move"),
              disabled: !reachable,
              onPress: () =>
                router.push({
                  pathname: "/move-copy",
                  params: { bookId: book.id, copyId: copy.id },
                }),
            },
            {
              label: t("copies.remove"),
              destructive: true,
              disabled: !reachable || stays,
              onPress: () => removeCopy(copy.id),
            },
          ],
    });

  return (
    <HeldRow
      held={heldCopy(copy.id)}
      label={heldLabel(copy.id)}
      nameRef={title}
      slimStyle={[rowStyles.row, rowStyles.rowLine]}
    >
      <FileLine
        icon={<FormatSymbol format="print" size={22} color={colors.inkMuted} />}
        title={name}
        titleRef={title}
        details={
          <>
            {copy.loan ? (
              <StatusLine
                icon="lent"
                label={t("copies.lentTo", {
                  name: copy.loan.contactName,
                  date: format.day(copy.loan.startedOn),
                })}
                color={colors.lent}
                style={styles.lent}
              >
                {t("copies.since", {
                  name: copy.loan.contactName,
                  date: format.day(copy.loan.startedOn),
                })}
              </StatusLine>
            ) : copy.location ? (
              <PlaceLine
                locationId={copy.location.id}
                path={formatPath(copy.location.path)}
              />
            ) : (
              <Text style={rowStyles.rowDetail}>{t("copies.noLocation")}</Text>
            )}
            {pending && <WaitingMark />}
          </>
        }
      >
        {loan ? (
          <ReturnButton
            key={loan.id}
            loan={loan}
            onReturned={() => setJustReturned(loan)}
            onOver={() => setJustReturned(undefined)}
          />
        ) : (
          <RowButton
            label={t("loans:lend.submit")}
            disabled={isBookHeld}
            onPress={() =>
              router.push({
                pathname: "/lend",
                params: { bookId: book.id, copyId: copy.id },
              })
            }
          />
        )}
        <MoreButton
          label={t("contents.more", { name })}
          disabled={isBookHeld}
          onPress={openMenu}
        />
      </FileLine>
    </HeldRow>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    lent: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "500",
      color: colors.lent,
    },
  }),
);

/** Where a copy stands, which opens the shelves there. */
function PlaceLine({ locationId, path }: { locationId: string; path: string }) {
  const rowStyles = useThemed(rowStylesThemed);
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={{ top: 12, bottom: 12 }}
      onPress={() => {
        showShelfAt(locationId);
        openLibrary();
      }}
      style={({ pressed }) => pressed && { opacity: 0.5 }}
    >
      <StatusLine icon="location" style={rowStyles.rowDetail}>
        {path}
      </StatusLine>
    </Pressable>
  );
}
