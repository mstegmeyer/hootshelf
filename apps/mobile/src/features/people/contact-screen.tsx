import { daysBetween, isSameDay } from "@hootshelf/core";
import { FlashList } from "@shopify/flash-list";
import { useMutation } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { ContactItem } from "../../data/contacts.ts";
import type { LoanItem } from "../../data/loans.ts";
import { findPerson, returnedBeside } from "../../data/people.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { sectionTitleStyle } from "../books/section.tsx";
import {
  LoanDetails,
  LoanNote,
  useFirstOpenLoan,
  useOpenLoanField,
} from "../loans/loan-details.tsx";
import { heldLoan, useLoanMenu } from "../loans/loan-menu.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useCoveredHeight } from "../shell/above-keyboard.ts";
import { useCard } from "../shell/card.ts";
import { FactColumn } from "../shell/fact-line.tsx";
import {
  Field,
  PrimaryButton,
  RowButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { readableColumn } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { openFromPage } from "../shell/open-from-page.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { Toolbar } from "../shell/toolbar";
import { useHeld } from "../sync/held.ts";
import { refresh, refreshCopy, useServerReachable } from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { putFirst } from "./held-order.ts";
import { LoanCard } from "./loan-card.tsx";
import { useKeptLoans, useOpenLoans } from "./open-loans.ts";

/** One person: what they have now, what came back, and their name. */
export function ContactScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation("phone-people");
  const styles = useThemed(themedStyles);
  const [knownName, setKnownName] = useState<string>();
  const person = useLocalData((db) => findPerson(db, id, knownName));
  if (person && person.name !== knownName) setKnownName(person.name);
  if (!person) {
    return <Text style={styles.gone}>{t("contact.gone")}</Text>;
  }
  return <Person key={person.id} person={person} />;
}

function Person({ person }: { person: ContactItem }) {
  const styles = useThemed(themedStyles);
  const sectionTitle = useThemed(sectionTitleStyle);
  const { t } = useTranslation(["phone-people", "loans", "contacts", "common"]);
  const { id, name } = person;
  const cards = putFirst(
    useOpenLoans("person", id),
    useFirstOpenLoan("person"),
  );
  const kept = useKeptLoans("person").ids;
  const returned = useLocalData((db) => returnedBeside(db, id, kept));
  const waiting = useWaitingIds().loans;
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const { hold } = useHeld();
  const { inset, scroll } = usePageEnd();
  const [isRenaming, setIsRenaming] = useState(false);
  // For the note of a loan.
  const list = useRef<ScrollViewInstance>(null);
  const covered = useCoveredHeight(list);

  const remove = () => {
    hold({
      keys: [`contact:${id}`],
      name,
      send: () =>
        callServer((api) => api.contacts[":id"].$delete({ param: { id } })),
      refresh: refreshCopy,
      errorMessage: (error) =>
        errorCode(error) === "contact_has_loans"
          ? t("contacts:hasLoans")
          : errorMessage(error),
    });
    router.back();
  };

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <Toolbar placement="right">
        <Toolbar.Button
          icon="pencil"
          accessibilityLabel={t("contacts:renameTitle", { name })}
          disabled={!reachable}
          onPress={() => setIsRenaming(true)}
        />
        {!person.lastLoanOn && (
          <Toolbar.Menu
            icon="ellipsis"
            accessibilityLabel={t("contacts:menu", { name })}
          >
            <Toolbar.MenuAction
              destructive
              disabled={!reachable}
              onPress={remove}
            >
              {t("contact.delete", { name })}
            </Toolbar.MenuAction>
          </Toolbar.Menu>
        )}
      </Toolbar>
      <FlashList
        ref={(flash) => {
          list.current = (flash?.getNativeScrollRef() ??
            null) as ScrollViewInstance | null;
        }}
        style={{ marginBottom: covered }}
        automaticallyAdjustKeyboardInsets
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          ...styles.content,
          paddingBottom: 32 + inset,
        }}
        data={returned}
        keyExtractor={(loan) => loan.id}
        ListHeaderComponent={
          <View>
            {!reachable && !isRenaming && (
              <View style={styles.hint}>
                <NeedsServerHint />
              </View>
            )}
            {isRenaming && (
              <Rename person={person} onDone={() => setIsRenaming(false)} />
            )}
            {cards.map(({ loan, daysLate }) => (
              <LoanCard
                key={loan.id}
                loan={loan}
                daysLate={daysLate}
                box="person"
                waiting={waiting.has(loan.id)}
              />
            ))}
            {returned.length > 0 && (
              <Text
                accessibilityRole="header"
                style={[sectionTitle, styles.heading]}
              >
                {t("loans:sections.returned")}
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Returned loan={item} waiting={waiting.has(item.id)} />
        )}
        ListFooterComponent={
          <View style={styles.footer}>
            <RowButton
              label={t("contact.lend", { name })}
              onPress={() =>
                router.push({
                  pathname: "/lend",
                  params: { contactId: id },
                })
              }
            />
          </View>
        }
      />
    </>
  );
}

function Rename({
  person: { id, name },
  onDone,
}: {
  person: ContactItem;
  onDone: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["phone-people", "contacts", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const [typed, setTyped] = useState(name);
  const save = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.contacts[":id"].$patch({
          param: { id },
          json: { name: typed },
        }),
      );
      await refresh();
    },
    onSuccess: onDone,
  });

  return (
    <View style={styles.rename}>
      <Field
        label={t("contacts:name")}
        value={typed}
        onChangeText={setTyped}
        maxLength={100}
        autoComplete="off"
        autoFocus
      />
      {!reachable && <NeedsServerHint />}
      <RefusalText
        message={
          save.error
            ? errorCode(save.error) === "contact_exists"
              ? t("contact.exists", { name: typed.trim() })
              : errorMessage(save.error)
            : null
        }
      />
      <PrimaryButton
        label={t("contacts:save")}
        busy={save.isPending}
        disabled={!typed.trim() || !reachable}
        onPress={() => save.mutate()}
      />
      <TextButton label={t("common:form.cancel")} onPress={onDone} />
    </View>
  );
}

function Returned({ loan, waiting }: { loan: LoanItem; waiting: boolean }) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["loans", "sync"]);
  const format = useFormat();
  const openMenu = useLoanMenu();
  const open = useOpenLoanField("person", loan.id);
  const title = useRef<HostInstance>(null);
  const endedOn = loan.endedOn ?? loan.startedOn;
  const lines = [
    loan.direction === "lent"
      ? null
      : t("borrowedFromName", { name: loan.contact.name }),
    isSameDay(loan.startedOn, endedOn)
      ? `${format.day(loan.startedOn)} · ${t("sameDay")}`
      : `${t("period", {
          start: format.day(loan.startedOn),
          end: format.day(endedOn),
        })} · ${t("days", { count: daysBetween(loan.startedOn, endedOn) })}`,
  ].filter((line) => line !== null);

  return (
    <View style={styles.between}>
      <HeldRow
        held={heldLoan(loan)}
        label={t("deleted", { title: loan.book.title })}
        nameRef={title}
        slimStyle={styles.row}
      >
        <View style={card}>
          <View style={styles.row}>
            <Pressable
              ref={title}
              accessibilityRole="button"
              accessibilityLabel={[
                loan.book.title,
                ...lines,
                waiting && t("sync:waitingMark"),
              ]
                .filter(Boolean)
                .join(", ")}
              onPress={() => openFromPage("people", loan.book.id)}
              style={({ pressed }) => [styles.book, pressed && styles.pressed]}
            >
              <BookCover
                id={loan.book.id}
                title={loan.book.title}
                authors={loan.book.authors}
                thumbnailUrl={loan.book.thumbnailUrl}
                size="spine"
                width={besideCover.width}
              />
              <View style={styles.text}>
                <Text style={styles.title} numberOfLines={2}>
                  {loan.book.title}
                </Text>
                {lines.map((line) => (
                  <Text key={line} style={styles.note}>
                    {line}
                  </Text>
                ))}
                {waiting && <WaitingMark />}
              </View>
            </Pressable>
            <MoreButton
              label={t("menu.label", { title: loan.book.title })}
              onPress={() => openMenu(loan, "person")}
            />
          </View>
          {(loan.note !== null || open !== null) && (
            <View style={styles.unfolded}>
              <FactColumn.Provider value={besideCover}>
                {(loan.note !== null || open === "note") && (
                  <LoanNote loan={loan} box="person" />
                )}
              </FactColumn.Provider>
              {open !== "note" && (
                <LoanDetails loan={loan} box="person" open={open} />
              )}
            </View>
          )}
        </View>
      </HeldRow>
    </View>
  );
}

const besideCover = { width: 36, gap: 12 };

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16 },
    gone: {
      padding: 32,
      fontSize: 15,
      lineHeight: 20,
      textAlign: "center",
      color: colors.inkMuted,
    },
    heading: { marginTop: 18, marginBottom: 3 },
    footer: { paddingTop: 18 },
    hint: { paddingBottom: 12 },
    rename: { gap: 10, paddingBottom: 12 },
    between: { paddingVertical: 5 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingLeft: 14,
      paddingRight: 4,
      paddingVertical: 8,
    },
    unfolded: { paddingHorizontal: 14, paddingBottom: 8, gap: 8 },
    book: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: besideCover.gap,
    },
    pressed: { opacity: 0.7 },
    text: { flex: 1, gap: 2 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
