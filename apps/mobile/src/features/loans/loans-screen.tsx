import {
  daysBetween,
  formatPath,
  isOverdue,
  isSameDay,
  todayIso,
} from "@hootshelf/core";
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
import { type LoanItem, type LoanList, listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { DeletableRows, NoneBox, Section } from "../books/section.tsx";
import { StatusLine } from "../books/status-line.tsx";
import { PeopleCard } from "../contacts/people-card.tsx";
import { usePageEnd } from "../player/mini-player.tsx";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { TextButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { MoreButton } from "../shell/more-button.tsx";
import { TwoPane } from "../shell/two-pane.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import {
  useLoadState,
  usePullToRefresh,
  useServerReachable,
} from "../sync/refresh.ts";
import { useWaitingIds, WaitingMark } from "../sync/waiting-mark.tsx";
import { heldLoan, useLoanMenu } from "./loan-menu.ts";
import { ReturnButton } from "./return-button.tsx";

/** How late a tap on "Undo" can come and still be meant for it. */
const lateTapMs = 500;

/** The loans just marked returned, which keep their row while "Undo" is on offer. */
function useKept() {
  const [ids, setIds] = useState<string[]>([]);
  const [justLetGo, setJustLetGo] = useState<string[]>([]);
  const without = (id: string) => (all: string[]) =>
    all.filter((other) => other !== id);
  return {
    ids,
    keep: (id: string) => setIds((all) => [...without(id)(all), id]),
    letGo: (id: string) => {
      setIds(without(id));
      setJustLetGo((all) => [...all, id]);
      setTimeout(() => setJustLetGo(without(id)), lateTapMs);
    },
    /** Whether rows have just moved up, maybe under a finger. */
    haveRowsMoved: justLetGo.length > 0,
  };
}
type Kept = ReturnType<typeof useKept>;

/** Lent out, borrowed and returned loans, and the people. */
export function LoansScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="loans">
      {state === "loaded" ? (
        <LoanLists />
      ) : (
        <NotLoaded state={state} title={t("nav.loans")} />
      )}
    </TwoPane>
  );
}

function LoanLists() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "common"]);
  // Overdue loans first, by the phone's today.
  const today = todayIso();
  const kept = useKept();
  const query = { today, kept: kept.ids };
  const lent = useLocalData((db) => listLoans(db, "lent", query));
  const borrowed = useLocalData((db) => listLoans(db, "borrowed", query));
  const returned = useLocalData((db) => listLoans(db, "returned", query));
  const waiting = useWaitingIds().loans;
  const [showReturned, setShowReturned] = useState(false);
  const { refreshing, onRefresh } = usePullToRefresh();
  const { inset, scroll } = usePageEnd();

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.loans") }} />
      <ScrollView
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { marginBottom: inset }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text style={styles.summary}>
          {[
            t("summary.lent", { count: lent.total }),
            t("summary.borrowed", { count: borrowed.total }),
          ].join(" · ")}
        </Text>
        <LoanSection
          list="lent"
          items={lent.items}
          waiting={waiting}
          kept={kept}
        />
        <LoanSection
          list="borrowed"
          items={borrowed.items}
          waiting={waiting}
          kept={kept}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showReturned }}
          onPress={() => setShowReturned(!showReturned)}
          style={styles.toggle}
        >
          <Text style={styles.toggleText}>{t("showReturned")}</Text>
          <Chevron direction={showReturned ? "down" : "right"} />
        </Pressable>
        {showReturned && (
          <LoanSection
            list="returned"
            items={returned.items}
            waiting={waiting}
            kept={kept}
          />
        )}
        <PeopleCard />
      </ScrollView>
    </>
  );
}

function LoanSection({
  list,
  items,
  waiting,
  kept,
}: {
  list: LoanList;
  items: LoanItem[];
  /** The loans with changes that wait to be sent. */
  waiting: Set<string>;
  kept: Kept;
}) {
  const { t } = useTranslation("loans");
  const reachable = useServerReachable();
  return (
    <Section
      title={`${t(`sections.${list}`)}${list === "returned" ? "" : ` · ${items.length}`}`}
      aside={
        list === "lent" ? (
          <TextButton
            label={t("lend.submit")}
            accessibilityLabel={t("lendBook")}
            onPress={() => router.push("/lend-book")}
          />
        ) : (
          list === "borrowed" && (
            <TextButton
              label={t("add")}
              disabled={!reachable}
              onPress={() =>
                router.push({
                  pathname: "/add-book",
                  params: { own: "borrowed" },
                })
              }
            />
          )
        )
      }
    >
      {list === "borrowed" && !reachable && <NeedsServerHint />}
      {items.length === 0 ? (
        <NoneBox text={t(`empty.${list}`)} />
      ) : (
        <DeletableRows>
          {items.map((loan) => (
            <LoanRow
              key={loan.id}
              list={list}
              loan={loan}
              waiting={waiting.has(loan.id)}
              kept={kept}
            />
          ))}
        </DeletableRows>
      )}
    </Section>
  );
}

function LoanRow({
  list,
  loan,
  waiting,
  kept,
}: {
  list: LoanList;
  loan: LoanItem;
  waiting: boolean;
  kept: Kept;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "books"]);
  const format = useFormat();
  const openMenu = useLoanMenu();
  const open = () => openBook("/loans", loan.book.id);
  const book = useRef<HostInstance>(null);

  const today = todayIso();
  const days = daysBetween(loan.startedOn, today);
  const since = days === 0 ? t("today") : t("days", { count: days });
  // One just returned looks as before while its row is kept.
  const overdue = isOverdue({ ...loan, endedOn: null }, today);
  const due =
    list !== "returned" && loan.dueOn
      ? t(overdue ? "overdue" : "dueOn", { date: format.day(loan.dueOn) })
      : undefined;
  const who =
    list === "borrowed"
      ? t("fromName", { name: loan.contact.name })
      : loan.contact.name;
  const prefix = [who, format.day(loan.startedOn)].join(" · ");
  const place =
    list === "lent"
      ? `${t("columns.goesBackTo")} ${
          loan.copy?.locationPath.length
            ? formatPath(loan.copy.locationPath)
            : t("noLocation")
        }`
      : undefined;

  const returnedLines = [
    loan.direction === "lent"
      ? t("lentToName", { name: loan.contact.name })
      : t("borrowedFromName", { name: loan.contact.name }),
    isSameDay(loan.startedOn, loan.endedOn ?? "")
      ? `${format.day(loan.startedOn)} · ${t("sameDay")}`
      : `${t("period", {
          start: format.day(loan.startedOn),
          end: format.day(loan.endedOn ?? ""),
        })} · ${t("days", {
          count: daysBetween(loan.startedOn, loan.endedOn ?? ""),
        })}`,
  ];

  const accessibilityLabel = [
    loan.book.title,
    ...(list === "returned"
      ? returnedLines
      : [`${prefix} · ${since}`, due, place]),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <HeldRow
      held={heldLoan(loan)}
      label={t("deleted", { title: loan.book.title })}
      nameRef={book}
      slimStyle={[styles.row, styles.slim]}
    >
      <View style={styles.row}>
        <View style={styles.line}>
          <Pressable
            ref={book}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            onPress={open}
            style={({ pressed }) => [styles.book, pressed && styles.pressed]}
          >
            <BookCover
              id={loan.book.id}
              title={loan.book.title}
              authors={loan.book.authors}
              thumbnailUrl={loan.book.thumbnailUrl}
              size="spine"
              width={36}
            />
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={1}>
                {loan.book.title}
              </Text>
              {list === "returned" ? (
                returnedLines.map((line, index) =>
                  // The row's label reads the sentence the pictogram stands for.
                  index === 0 && loan.direction === "lent" ? (
                    <StatusLine key={line} icon="lent" style={styles.note}>
                      {loan.contact.name}
                    </StatusLine>
                  ) : (
                    <Text key={line} style={styles.note} numberOfLines={2}>
                      {line}
                    </Text>
                  ),
                )
              ) : (
                <>
                  <Text style={styles.note} numberOfLines={2}>
                    {`${prefix} · ${since}`}
                  </Text>
                  {due && (
                    <Text
                      style={[styles.note, overdue && styles.overdue]}
                      numberOfLines={2}
                    >
                      {due}
                    </Text>
                  )}
                  {place && (
                    <Text style={styles.note} numberOfLines={2}>
                      {place}
                    </Text>
                  )}
                </>
              )}
              {waiting && <WaitingMark />}
            </View>
          </Pressable>
          <MoreButton
            label={t("menu.label", { title: loan.book.title })}
            disabled={kept.ids.includes(loan.id)}
            onPress={() => openMenu(loan)}
          />
        </View>
        {list !== "returned" && (
          <View
            pointerEvents={kept.haveRowsMoved ? "none" : "auto"}
            style={styles.underText}
          >
            <ReturnButton
              loan={loan}
              onReturned={() => kept.keep(loan.id)}
              onOver={() => kept.letGo(loan.id)}
            />
          </View>
        )}
      </View>
    </HeldRow>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 32, gap: 24 },
    summary: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    row: {
      rowGap: 6,
      paddingLeft: 14,
      paddingRight: 4,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    line: { flexDirection: "row", alignItems: "center", gap: 8 },
    // Past the cover, which is 36 wide, and the gap beside it.
    underText: { paddingLeft: 48, paddingRight: 10, alignItems: "flex-start" },
    slim: { paddingRight: 14 },
    book: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
    pressed: { opacity: 0.7 },
    text: { flex: 1, gap: 2 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    overdue: { fontWeight: "600", color: colors.danger },
    toggle: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 48,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    toggleText: { fontSize: 15, fontWeight: "500", color: colors.ink },
  }),
);
