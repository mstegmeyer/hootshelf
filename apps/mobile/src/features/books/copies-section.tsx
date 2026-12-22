import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { formatPath } from "../locations/path.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { FormatSymbol } from "./format-symbol.tsx";
import { Rows, rowStylesThemed, Section } from "./section.tsx";
import { StatusLine } from "./status-line.tsx";

type Copy = BookDetail["copies"][number];

/** The book's copies; nothing when it has none, which the line of what is missing offers instead. */
export function Copies({
  book,
  onLeave,
}: {
  book: BookDetail;
  onLeave: () => void;
}) {
  const { t } = useTranslation("books");
  const reachable = useServerReachable();
  if (book.copies.length === 0) return null;
  return (
    <Section
      title={t("copies.title")}
      aside={
        <TextButton
          label={t("copies.add")}
          disabled={!reachable}
          onPress={() =>
            router.push({ pathname: "/add-copy", params: { bookId: book.id } })
          }
        />
      }
    >
      <Rows>
        {book.copies.map((copy, index) => (
          <CopyRow
            key={copy.id}
            book={book}
            copy={copy}
            first={index === 0}
            reachable={reachable}
            onLeave={onLeave}
          />
        ))}
      </Rows>
      {!reachable && <NeedsServerHint />}
    </Section>
  );
}

function CopyRow({
  book,
  copy,
  first,
  reachable,
  onLeave,
}: {
  book: BookDetail;
  copy: Copy;
  first: boolean;
  reachable: boolean;
  onLeave: () => void;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "loans", "common"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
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
  const remove = useMutation({
    mutationFn: (_: { last: boolean }) =>
      callServer((api) =>
        api.books[":id"].copies[":copyId"].$delete({
          param: { id: book.id, copyId: copy.id },
        }),
      ),
    onSuccess: ({ bookKept, bookInLibrary }, { last }) => {
      if (!bookKept) onLeave();
      if (last && bookInLibrary) {
        showSnackbar({ message: t("remove.stays", { title: book.title }) });
      }
      refresh();
    },
    onError: (error) => {
      // Lent out on another device since the last refresh, which shows it.
      if (errorCode(error) === "copy_lent") {
        refresh();
        Alert.alert(t("copies.removeLent"));
      } else {
        Alert.alert(errorMessage(error));
      }
    },
  });
  const last = book.copies.length === 1 && book.files.length === 0;
  const confirmRemove = () =>
    Alert.alert(
      t("copies.removeTitle"),
      last ? t("copies.removeLast") : t("copies.removeOne"),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("copies.removeSubmit"),
          style: "destructive",
          onPress: () => remove.mutate({ last }),
        },
      ],
    );

  return (
    <View style={[rowStyles.row, !first && rowStyles.rowLine]}>
      <View style={rowStyles.rowMain}>
        <FormatSymbol format="print" size={22} color={colors.inkMuted} />
        <View style={rowStyles.rowBeside}>
          <Text style={rowStyles.rowTitle}>
            {copy.format
              ? t(`copies.formats.${copy.format}`)
              : t("copies.copy")}
          </Text>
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
        </View>
      </View>
      <View style={rowStyles.actions}>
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
          <>
            <RowButton
              label={t("copies.move")}
              disabled={!reachable}
              onPress={() =>
                router.push({
                  pathname: "/move-copy",
                  params: { bookId: book.id, copyId: copy.id },
                })
              }
            />
            <RowButton
              label={t("copies.remove")}
              disabled={!reachable || remove.isPending}
              onPress={confirmRemove}
            />
          </>
        )}
      </View>
    </View>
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
