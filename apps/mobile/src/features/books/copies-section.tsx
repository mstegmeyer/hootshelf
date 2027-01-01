import { formatPath } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { type LoanItem, listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { showShelfAt } from "../library/library-view.ts";
import { openLoanField } from "../loans/loan-details.tsx";
import { ReturnButton } from "../loans/return-button.tsx";
import { callServer, useErrorMessage } from "../server/call.ts";
import { showActionMenu } from "../shell/action-menu";
import { Chevron } from "../shell/chevron.tsx";
import { openLibrary } from "../shell/chosen-book.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { MoreButton } from "../shell/more-button.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { useHeld } from "../sync/held.ts";
import { refresh } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { FormatSymbol } from "./format-symbol.tsx";
import { useHoldCopy } from "./hold-removal.ts";
import { createNoteSaver } from "./note-draft.ts";
import { type CopyFormat, copyFormats } from "./ownership.tsx";
import { heldBook, heldCopy } from "./removal.ts";
import { rowStylesThemed } from "./section.tsx";
import { useMoveCopy } from "./use-move-copy.ts";

type Copy = BookDetail["copies"][number];

/**
 * A copy: where it stands, which a press moves, or who has it, with its format,
 * its note, lending and returning.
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
  const today = useToday();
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
  const place = copy.location ? formatPath(copy.location.path) : "";
  const name = copy.format
    ? t(`copies.formats.${copy.format}`)
    : t("copies.copy");
  const move = useMoveCopy(book);
  const errorMessage = useErrorMessage();
  const change = useMutation({
    mutationFn: async (json: { format?: CopyFormat | null; note?: string }) => {
      await callServer((api) =>
        api.books[":id"].copies[":copyId"].$patch({
          param: { id: book.id, copyId: copy.id },
          json,
        }),
      );
      await refresh();
    },
    onError: (error) =>
      showSnackbar({ message: errorMessage(error), tone: "error" }),
  });
  const chooseFormat = () =>
    showActionMenu({
      title: t("copies.format"),
      cancel: t("common:form.cancel"),
      actions: [...copyFormats, null].map((format) => ({
        label: format ? t(`copies.formats.${format}`) : t("details.none"),
        onPress: () => change.mutate({ format }),
      })),
    });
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
              onPress: () => {
                openLoanField("person", lentLoan.id, "returned");
                router.push({
                  pathname: "/people/contacts/[id]",
                  params: { id: lentLoan.contact.id },
                });
              },
            },
          ]
        : [
            ...(copy.location
              ? [
                  {
                    label: t("house.showShelf"),
                    onPress: () => {
                      if (copy.location) showShelfAt(copy.location.id);
                      openLibrary();
                    },
                  },
                ]
              : []),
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
      <View style={[rowStyles.row, rowStyles.rowLine, styles.row]}>
        <View style={styles.icon}>
          <FormatSymbol format="print" size={22} color={colors.inkMuted} />
        </View>
        <View style={styles.text}>
          {copy.loan ? (
            <>
              <Text
                ref={title}
                accessibilityLabel={t("copies.lentTo", {
                  name: copy.loan.contactName,
                  date: format.day(copy.loan.startedOn),
                })}
                style={[rowStyles.rowTitle, { color: colors.lent }]}
              >
                {t("copies.since", {
                  name: copy.loan.contactName,
                  date: format.day(copy.loan.startedOn),
                })}
              </Text>
              {loan?.dueOn && (
                <Text style={rowStyles.rowDetail}>
                  {t("loans:card.dueBack", {
                    date: format.shortDay(loan.dueOn, today),
                  })}
                </Text>
              )}
            </>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                place ? t("head.stands", { place }) : t("head.standsNowhere")
              }
              disabled={isBookHeld}
              onPress={() => move(copy)}
              style={({ pressed }) => [
                styles.target,
                pressed && styles.pressed,
              ]}
            >
              <Text ref={title} style={rowStyles.rowTitle}>
                {place || t("copies.noLocation")}
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t("copies.format")}: ${name}`}
            accessibilityState={{ disabled: !reachable || isBookHeld }}
            disabled={!reachable || isBookHeld}
            onPress={chooseFormat}
            style={({ pressed }) => [
              styles.target,
              styles.format,
              (pressed || !reachable) && styles.pressed,
            ]}
          >
            <Text style={rowStyles.rowDetail}>
              {copy.format ? name : t("house.format")}
            </Text>
            <Chevron direction="down" />
          </Pressable>
          <Note
            note={copy.note}
            disabled={!reachable || isBookHeld}
            onSave={(note) => change.mutateAsync({ note })}
          />
          {pending && <WaitingMark />}
        </View>
        <View style={styles.buttons}>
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
        </View>
      </View>
    </HeldRow>
  );
}

/** A copy's note as text that becomes a field. */
function Note({
  note,
  disabled,
  onSave,
}: {
  note: string | null;
  disabled: boolean;
  /** Rejects when it was not saved, and has said why. */
  onSave: (note: string) => Promise<unknown>;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("books");
  const [typed, setTyped] = useState<string | null>(null);
  const send = useRef(onSave);
  send.current = onSave;
  const [saver] = useState(() => createNoteSaver((text) => send.current(text)));
  const unsaved = useRef<{ typed: string | null; note: string | null }>(null);
  unsaved.current = { typed, note };
  // Another book in the pane takes the field away without a blur.
  useEffect(
    () => () => {
      const last = unsaved.current;
      if (last && last.typed !== null) void saver(last.typed, last.note);
    },
    [saver],
  );
  const save = async () => {
    if (typed === null || !(await saver(typed, note))) return;
    // What was typed since stays in the field.
    setTyped((now) => (now === typed ? null : now));
  };
  if (typed !== null) {
    return (
      <TextInput
        accessibilityLabel={t("copies.note")}
        value={typed}
        onChangeText={setTyped}
        onBlur={save}
        onSubmitEditing={save}
        maxLength={500}
        returnKeyType="done"
        autoFocus
        style={[styles.field, { color: colors.ink }]}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => setTyped(note ?? "")}
      style={({ pressed }) => [
        styles.target,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <Text style={rowStyles.rowDetail}>{note || t("house.addNote")}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: { columnGap: 12 },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.raised,
      alignItems: "center",
      justifyContent: "center",
    },
    text: { flexGrow: 1, flexBasis: 150 },
    target: { minHeight: 44, justifyContent: "center" },
    format: {
      flexDirection: "row",
      alignItems: "center",
      // `target` centres along the row here.
      justifyContent: "flex-start",
      gap: 6,
    },
    field: {
      minHeight: 44,
      fontSize: 15,
      borderBottomWidth: 1,
      borderBottomColor: colors.control,
    },
    buttons: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginLeft: "auto",
    },
    pressed: { opacity: 0.5 },
  }),
);
