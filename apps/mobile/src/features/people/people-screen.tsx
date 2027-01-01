import { router, Stack } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { ContactItem } from "../../data/contacts.ts";
import { houseFaces, namesakes, peopleAtRest } from "../../data/people.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { DeletableRows, Section } from "../books/section.tsx";
import { usePageEnd } from "../player/mini-player.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { useAboveKeyboard } from "../shell/above-keyboard.ts";
import { Chevron } from "../shell/chevron.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { readableColumn } from "../shell/layout.ts";
import { Toolbar } from "../shell/toolbar";
import { TwoPane } from "../shell/two-pane.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import {
  useLoadState,
  usePullToRefresh,
  useServerReachable,
} from "../sync/refresh.ts";
import { useWaitingIds } from "../sync/waiting-mark.tsx";
import { OwnWishlist } from "../wishlist/own-wishlist.tsx";
import { Avatar } from "./avatar.tsx";
import { Faces } from "./faces.tsx";
import { LoanCard } from "./loan-card.tsx";
import { useOpenLoans } from "./open-loans.ts";

/** More cards than this are asked for, so that the page opens at once. */
const atFirst = 20;

/** Who has which book, who is in the house, and what one wishes for. */
export function PeopleScreen() {
  const { t } = useTranslation("people");
  const state = useLoadState();
  return (
    <TwoPane tab="people">
      {state === "loaded" ? (
        <People />
      ) : (
        <NotLoaded state={state} title={t("title")} />
      )}
    </TwoPane>
  );
}

function People() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["people", "phone-people", "loans"]);
  const userId = useSession().user?.id ?? "";
  const cards = useOpenLoans("people");
  const waiting = useWaitingIds().loans;
  const faces = useLocalData((db) => houseFaces(db, userId));
  const [showAll, setShowAll] = useState(false);
  const reachable = useServerReachable();
  const { refreshing, onRefresh } = usePullToRefresh();
  // For the note of a loan card.
  const aboveKeyboard = useAboveKeyboard();
  const { inset, scroll } = usePageEnd((event) =>
    aboveKeyboard.onScroll?.(event),
  );

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <Toolbar placement="right">
        <Toolbar.Menu
          icon="person.badge.plus"
          accessibilityLabel={t("phone-people:add")}
        >
          <Toolbar.MenuAction onPress={() => router.push("/lend")}>
            {t("loans:lendBook")}
          </Toolbar.MenuAction>
          <Toolbar.MenuAction
            disabled={!reachable}
            onPress={() =>
              router.push({
                pathname: "/add-book",
                params: { own: "borrowed" },
              })
            }
          >
            {t("phone-people:addBorrowed")}
          </Toolbar.MenuAction>
          <Toolbar.MenuAction
            disabled={!reachable}
            onPress={() => router.push("/person")}
          >
            {t("phone-people:addPerson")}
          </Toolbar.MenuAction>
        </Toolbar.Menu>
      </Toolbar>
      <ScrollView
        {...aboveKeyboard}
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {!reachable && <NeedsServerHint />}
        {cards.length === 0 ? (
          <Text style={styles.empty}>{t("phone-people:nothingAway")}</Text>
        ) : (
          <View>
            {(showAll ? cards : cards.slice(0, atFirst)).map(
              ({ loan, daysLate }) => (
                <LoanCard
                  key={loan.id}
                  loan={loan}
                  daysLate={daysLate}
                  box="people"
                  waiting={waiting.has(loan.id)}
                />
              ),
            )}
            {!showAll && cards.length > atFirst && (
              <TextButton
                label={t("away.showAll", { count: cards.length })}
                onPress={() => setShowAll(true)}
              />
            )}
          </View>
        )}
        {faces.length > 0 && (
          <Section title={t("phone-people:house")}>
            <Faces people={faces} />
          </Section>
        )}
        <OwnWishlist />
        <Before />
      </ScrollView>
    </>
  );
}

/** Those who have no book of ours, nor we of theirs. */
function Before() {
  const { t } = useTranslation("phone-people");
  const people = useLocalData(peopleAtRest);
  const alike = namesakes(people);
  if (people.length === 0) return null;
  return (
    <Section title={t("before.title")}>
      <DeletableRows>
        {people.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            hasNamesake={alike.has(person.id)}
          />
        ))}
      </DeletableRows>
    </Section>
  );
}

function PersonRow({
  person,
  hasNamesake,
}: {
  person: ContactItem;
  hasNamesake: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["phone-people", "contacts"]);
  const format = useFormat();
  const today = useToday();
  const name = useRef<HostInstance>(null);
  const last = !person.lastLoanOn
    ? t("before.never")
    : hasNamesake
      ? t("before.lastOn", { date: format.day(person.lastLoanOn) })
      : t("before.last", {
          month: format.shortMonth(person.lastLoanOn, today),
        });

  return (
    <HeldRow
      held={`contact:${person.id}`}
      label={t("contacts:deleted", { name: person.name })}
      nameRef={name}
      slimStyle={styles.row}
    >
      <Pressable
        ref={name}
        accessibilityRole="button"
        accessibilityLabel={`${person.name}, ${last}`}
        onPress={() =>
          router.push({
            pathname: "/people/contacts/[id]",
            params: { id: person.id },
          })
        }
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Avatar person={person} size={32} />
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={2}>
            {person.name}
          </Text>
          <Text style={styles.last}>{last}</Text>
        </View>
        <Chevron direction="right" />
      </Pressable>
    </HeldRow>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 28 },
    empty: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    pressed: { opacity: 0.7 },
    text: { flex: 1 },
    name: { fontSize: 17, lineHeight: 22, color: colors.ink },
    last: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);
