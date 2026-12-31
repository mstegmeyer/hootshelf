import { formatPath } from "@hootshelf/core";
import { router } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { type HostInstance, StyleSheet, Text } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { showActionMenu } from "../shell/action-menu";
import { RowButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { MoreButton } from "../shell/more-button.tsx";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { FormatSymbol } from "./format-symbol.tsx";
import { useHoldCopy } from "./hold-removal.ts";
import { heldCopy } from "./removal.ts";
import { FileLine, rowStylesThemed } from "./section.tsx";
import { StatusLine } from "./status-line.tsx";

type Copy = BookDetail["copies"][number];

/** A copy: where it is or who has it, lending, and in "…" moving and removal. */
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
  const returned = useLocalData(
    (db) => listLoans(db, "returned", { copyId: copy.id }).items,
  );
  const pending = [lentLoan, ...returned].some(
    (loan) => loan && waiting.loans.has(loan.id),
  );
  const { heldLabel, removeCopy } = useHoldCopy(book, onLeave);
  const title = useRef<HostInstance>(null);
  const name = copy.format
    ? t(`copies.formats.${copy.format}`)
    : t("copies.copy");
  const openMenu = () =>
    showActionMenu({
      title: name,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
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
          disabled: !reachable,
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
              <StatusLine icon="location" style={rowStyles.rowDetail}>
                {formatPath(copy.location.path)}
              </StatusLine>
            ) : (
              <Text style={rowStyles.rowDetail}>{t("copies.noLocation")}</Text>
            )}
            {pending && <WaitingMark />}
          </>
        }
      >
        {lentLoan ? (
          <RowButton
            label={t("loans:markReturnedShort")}
            accessibilityLabel={t("loans:markReturned")}
            onPress={() =>
              router.push({
                pathname: "/return",
                params: { loanId: lentLoan.id },
              })
            }
          />
        ) : (
          <RowButton
            label={t("loans:lend.submit")}
            onPress={() =>
              router.push({
                pathname: "/lend",
                params: { bookId: book.id, copyId: copy.id },
              })
            }
          />
        )}
        {!copy.loan && (
          <MoreButton label={t("contents.more", { name })} onPress={openMenu} />
        )}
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
