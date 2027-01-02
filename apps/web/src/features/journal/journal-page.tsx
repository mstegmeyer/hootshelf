import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronDown, Library, List, Users } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Pill } from "../../components/ui/pill";
import { Segmented } from "../../components/ui/segmented";
import { Select } from "../../components/ui/select";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { sessionQuery } from "../../lib/session";
import { lateIn } from "../books/book-page-loading";
import { FormatIcon } from "../books/format-icon";
import { summaryQuery } from "../library/queries";
import { WaysToBegin } from "../library/ways-to-begin";
import { useIsCleared } from "../reading/clear-status";
import { MemberAvatar } from "../reading/member-avatar";
import { BooksDialog } from "../statistics/books-dialog";
import { type Bar, membersQuery } from "../statistics/queries";
import { deedsText } from "./lede";
import { type FinishedRead, type Journal, journalQuery } from "./queries";
import { household, type JournalSearch } from "./search";
import { StoppedList, useStopped } from "./stopped-list";
import { useCounted } from "./use-counted";
import { WantShelf } from "./want-shelf";
import { type Kind, kindOf, kinds, yearFigures, yearsToChoose } from "./year";
import { YearSections } from "./year-sections";
import { YearList, YearShelf } from "./year-shelf";

const asListKey = "journal.asList";

type Member = { id: string; name: string };

/** Whose year it is: yours, a member's, or everybody's at home. */
function useTitles() {
  const { t } = useTranslation("journal");
  return ({
    year,
    isHousehold,
    isSelf,
    name,
  }: {
    year: number;
    isHousehold: boolean;
    isSelf: boolean;
    name: string | undefined;
  }) => {
    if (isHousehold) return t("titleHousehold", { year });
    if (isSelf) return t("title", { year });
    return name ? t("titleOf", { name, year }) : String(year);
  };
}

export function JournalPage() {
  const { t } = useTranslation("journal");
  const { t: common } = useTranslation("common");
  const search = useSearch({ from: "/_app/journal" });
  const navigate = useNavigate({ from: "/journal" });
  const choose = (changes: Partial<JournalSearch>) =>
    void navigate({
      search: (prev) => ({ ...prev, ...changes }),
      replace: true,
      resetScroll: false,
    });

  const now = new Date();
  const thisYear = now.getFullYear();
  const year = search.year ?? thisYear;
  const { data: session } = useQuery(sessionQuery);
  const members = useQuery(membersQuery);
  const me = session?.user;
  // A link can name somebody who has left the household since.
  const isGone =
    search.who !== household &&
    search.who !== me?.id &&
    members.data?.every(({ id }) => id !== search.who);
  const who = (isGone ? undefined : search.who) ?? me?.id ?? household;
  const userId = who === household ? undefined : who;

  const query = useQuery({
    ...journalQuery(userId, year),
    placeholderData: keepPreviousData,
  });
  const journal = query.data;
  const summary = useQuery(summaryQuery);
  const hasNoReads =
    journal?.reads.length === 0 && journal.statistics.years.length === 0;
  const isNew = hasNoReads && summary.data?.known === 0;
  const nameOf = (id: string | undefined) =>
    [...(members.data ?? []), ...(me ? [me] : [])].find((m) => m.id === id)
      ?.name;

  const titleOf = useTitles();
  useDocumentTitle(common("nav.journal"));
  // What the page shows, which follows the choice when the answer is there.
  const shownYear = journal?.year ?? year;
  const shownUser = journal ? journal.userId : userId;
  const isSelf = shownUser !== undefined && shownUser === me?.id;
  const title = titleOf({
    year: shownYear,
    isHousehold: shownUser === undefined,
    isSelf,
    name: nameOf(shownUser),
  });

  const whoReads = () => {
    if (shownUser === undefined) return t("lede.household");
    if (isSelf) return t("lede.you");
    const name = nameOf(shownUser) ?? journal?.reads[0]?.user.name;
    return name && t("lede.member", { name });
  };

  return (
    <>
      <PageHeader
        title={String(shownYear)}
        actions={
          <div className="flex w-full min-w-0 flex-wrap items-center gap-3 md:w-auto">
            <YearChoice
              years={journal?.statistics.years}
              thisYear={thisYear}
              year={year}
              onChoose={(next) =>
                choose({ year: next === thisYear ? undefined : next })
              }
            />
            <WhoChoice
              who={who}
              me={me}
              members={members.data}
              isPending={members.isPending}
              onChoose={(next) =>
                choose({ who: next === me?.id ? undefined : next })
              }
            />
          </div>
        }
      />
      <section aria-label={title} aria-busy={query.isPlaceholderData}>
        {query.isError && !journal ? (
          <QueryError
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : isNew ? (
          <WaysToBegin />
        ) : (
          <TheYear
            // An empty year is not to show before it is known to be a new house.
            journal={hasNoReads && summary.isPending ? undefined : journal}
            year={shownYear}
            thisMonth={shownYear === thisYear ? now.getMonth() + 1 : undefined}
            isPast={shownYear < thisYear}
            who={whoReads()}
            isSelf={isSelf}
            kind={search.kind}
            onChooseKind={(kind) => choose({ kind, list: undefined })}
            isStopped={search.list === "stopped"}
            onChooseStopped={(on) =>
              choose({ list: on ? "stopped" : undefined, kind: undefined })
            }
          />
        )}
      </section>
      {journal && !isNew && (
        <YearSections
          journal={journal}
          thisMonth={shownYear === thisYear ? now.getMonth() + 1 : undefined}
          isSelf={isSelf}
          name={nameOf(shownUser)}
        />
      )}
    </>
  );
}

function YearChoice({
  years,
  thisYear,
  year,
  onChoose,
}: {
  /** Missing until the first answer. */
  years: number[] | undefined;
  thisYear: number;
  year: number;
  onChoose: (year: number) => void;
}) {
  const { t } = useTranslation("journal");
  // Until they are known, two stand in unseen and keep the room.
  const { earlier, last } = yearsToChoose(
    years ?? [thisYear - 1],
    thisYear,
    year,
  );
  // One year is no choice.
  if (earlier.length + last.length < 2) return null;
  const isEarlier = earlier.includes(year);
  return (
    <div
      className={cn(
        "flex max-w-full flex-wrap items-center gap-2 max-md:w-full",
        !years && "invisible",
      )}
    >
      {earlier.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant={isEarlier ? "secondary" : "ghost"}>
              {isEarlier ? year : t("earlier")}
              <ChevronDown aria-hidden size={16} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={String(year)}
              onValueChange={(next) => onChoose(Number(next))}
            >
              {earlier.map((one) => (
                <DropdownMenuRadioItem key={one} value={String(one)}>
                  {one}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Segmented
        kind="switch"
        label={t("chooseYear")}
        className="flex flex-wrap"
        itemClassName="px-3 tabular-nums md:px-[15px]"
        items={last.map((one) => ({ value: String(one), label: one }))}
        value={String(year)}
        onChange={(next) => onChoose(Number(next))}
      />
    </div>
  );
}

function WhoChoice({
  who,
  me,
  members = [],
  isPending,
  onChoose,
}: {
  who: string;
  me: Member | undefined;
  members?: Member[];
  isPending: boolean;
  onChoose: (who: string) => void;
}) {
  const { t } = useTranslation(["journal", "statistics"]);
  const choices = [
    ...(me ? [me] : []),
    ...members.filter(({ id }) => id !== me?.id),
    { id: household, name: t("everyone") },
  ];
  const chosen = choices.find(({ id }) => id === who);
  return (
    // As wide as before once the members are in it, and no list opens without them.
    <div
      className={cn(
        "relative w-56 max-md:min-w-40 max-md:flex-1",
        isPending && "invisible",
      )}
    >
      <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center">
        {who === household ? (
          <span className="flex size-7 items-center justify-center rounded-full bg-accent-tint text-accent-hover">
            <Users aria-hidden size={15} />
          </span>
        ) : (
          chosen && <MemberAvatar name={chosen.name} own={who === me?.id} />
        )}
      </span>
      <Select
        aria-label={t("statistics:whose")}
        value={who}
        onChange={(event) => onChoose(event.target.value)}
        className="h-11 w-full rounded-round pl-11 font-semibold text-sm"
      >
        {!chosen && <option value={who} hidden />}
        {choices.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
    </div>
  );
}

function TheYear({
  journal,
  year,
  thisMonth,
  isPast,
  who,
  isSelf,
  kind: wantedKind,
  onChooseKind,
  isStopped,
  onChooseStopped,
}: {
  journal: Journal | undefined;
  year: number;
  /** 1 to 12 in the running year. */
  thisMonth: number | undefined;
  isPast: boolean;
  /** With the verb that helps the one in the sentence; missing for a stranger. */
  who: string | undefined;
  isSelf: boolean;
  kind: Kind | undefined;
  onChooseKind: (kind: Kind | undefined) => void;
  isStopped: boolean;
  onChooseStopped: (on: boolean) => void;
}) {
  const { t } = useTranslation("journal");
  const stopped = useStopped(isSelf);
  const showsStopped = isSelf && isStopped;
  const isCleared = useIsCleared();
  const isThere = ({ readingId }: { readingId?: string }) =>
    !readingId || !isCleared({ id: readingId, status: "read" });
  const reads = (journal?.reads ?? []).filter(isThere);
  const undated = (journal?.undated ?? []).filter(isThere);
  // A type stays chosen in the address, also for a year that has no book of it.
  const kind = reads.some((read) => kindOf(read) === wantedKind)
    ? wantedKind
    : undefined;

  const [asList, setAsList] = useState(
    () => localStorage.getItem(asListKey) === "true",
  );
  const showAsList = (next: boolean) => {
    localStorage.setItem(asListKey, String(next));
    setAsList(next);
  };
  const [bar, setBar] = useState<Bar | null>(null);
  const empty = () => {
    if (isPast) return t("shelf.emptyPast", { year });
    return isSelf
      ? t("shelf.emptyYours", { year })
      : t("shelf.emptyYet", { year });
  };

  return (
    <>
      {journal ? (
        <Lede
          journal={journal}
          reads={reads}
          who={who}
          empty={reads.length === 0 ? empty() : undefined}
        />
      ) : (
        <FiguresLoading />
      )}
      {isSelf && thisMonth !== undefined && <WantShelf />}
      {(reads.length > 0 || stopped.count > 0 || showsStopped) && (
        <KindChoice
          reads={reads}
          kind={kind}
          onChoose={onChooseKind}
          isStopped={showsStopped}
        >
          {(stopped.count > 0 || showsStopped) && (
            <Pill
              pressed={showsStopped}
              onClick={() => onChooseStopped(!showsStopped)}
            >
              {t("lists.stopped")}
              <Count value={stopped.count} />
            </Pill>
          )}
        </KindChoice>
      )}
      {showsStopped ? (
        <StoppedList stopped={stopped} />
      ) : asList && reads.length > 0 ? (
        <YearList reads={reads} journal={journal} kind={kind} year={year} />
      ) : (
        <YearShelf
          reads={reads}
          journal={journal}
          kind={kind}
          year={year}
          runningMonth={thisMonth}
          onOpenMonth={(month) => setBar({ kind: "finished", year, month })}
        />
      )}
      <div
        className="mt-4 flex min-h-9 flex-wrap items-center gap-2 touch:min-h-11"
        hidden={showsStopped}
      >
        {reads.length > 0 && (
          <Button
            variant="secondary"
            size="small"
            onClick={() => showAsList(!asList)}
          >
            {asList ? (
              <Library aria-hidden size={16} />
            ) : (
              <List aria-hidden size={16} />
            )}
            {t(asList ? "shelf.asShelf" : "shelf.asList")}
          </Button>
        )}
        {undated.length > 0 && (
          <Button
            variant="ghost"
            size="small"
            onClick={() => setBar({ kind: "undated" })}
          >
            {t("shelf.undated", { count: undated.length })}
          </Button>
        )}
      </div>
      {bar && (
        <BooksDialog
          userId={journal?.userId}
          bar={bar}
          onClose={() => setBar(null)}
        />
      )}
    </>
  );
}

function KindChoice({
  reads,
  kind: chosen,
  onChoose,
  isStopped,
  children,
}: {
  reads: FinishedRead[];
  kind: Kind | undefined;
  onChoose: (kind: Kind | undefined) => void;
  isStopped: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation(["journal", "library", "statistics"]);
  const { byKind } = yearFigures(reads, nothingRead);
  const [all = 0, ...counted] = useCounted([
    reads.length,
    ...kinds.map((kind) => byKind[kind]),
  ]);
  return (
    <fieldset
      aria-label={t("library:format.label")}
      className="mt-6 flex flex-wrap gap-2"
    >
      <Pill
        pressed={!isStopped && chosen === undefined}
        onClick={() => onChoose(undefined)}
      >
        {t("kinds.all")}
        <Count value={all} />
      </Pill>
      {kinds.map(
        (kind, at) =>
          byKind[kind] > 0 && (
            <Pill
              key={kind}
              pressed={chosen === kind}
              onClick={() => onChoose(chosen === kind ? undefined : kind)}
            >
              {kind === "unknown" ? (
                t("statistics:byFormat.none")
              ) : (
                <>
                  <FormatIcon format={kind} size={17} />
                  {t(`kinds.${kind}`)}
                </>
              )}
              <Count value={counted[at] ?? 0} />
            </Pill>
          ),
      )}
      {children}
    </fieldset>
  );
}

function Count({ value }: { value: number }) {
  const format = useFormat();
  return (
    <span className="font-medium text-[13px] tabular-nums opacity-72">
      {format.number(value)}
    </span>
  );
}

const nothingRead = { pagesRead: 0, listened: [], pagesPerMonth: [0] };

/** The year in a sentence or two. */
function Lede({
  journal,
  reads,
  who,
  empty,
}: {
  journal: Journal;
  /** Those on the shelf. */
  reads: FinishedRead[];
  who: string | undefined;
  /** Said of a year without books. */
  empty: string | undefined;
}) {
  const { t } = useTranslation("journal");
  const format = useFormat();
  const { statistics, inBestMonth, reads: allReads } = journal;
  const { byKind, pages, time, bestMonth } = yearFigures(reads, statistics);
  const [countedPages = 0, countedTime = 0, ...counted] = useCounted([
    pages,
    time,
    ...kinds.map((kind) => byKind[kind]),
  ]);

  const mostPages = () => {
    const { pagesPerMonth } = statistics;
    // Of a single month it goes without saying.
    if (bestMonth === null || pagesPerMonth.filter(Boolean).length < 2) return;
    const month = format.month(new Date(0, bestMonth - 1));
    const [first] = inBestMonth;
    const isLeaving = allReads.some(
      (read) => read.book.id === first?.book.id && !reads.includes(read),
    );
    const inMonth = pagesPerMonth[bestMonth - 1] ?? 0;
    const hasMost = (first?.amount ?? 0) > inMonth / 2;
    return first && hasMost && !isLeaving
      ? t("lede.bestMonthBook", { month, title: first.book.title })
      : t("lede.bestMonth", { month });
  };

  const sentences = [
    who &&
      deedsText({
        t,
        number: format.number,
        list: format.list,
        who,
        amounts: {
          byKind: Object.fromEntries(
            kinds.map((kind, at) => [kind, counted[at] ?? 0]),
          ) as Record<Kind, number>,
          pages: countedPages,
          time: countedTime,
        },
      }),
    mostPages(),
    empty,
  ];
  const yearBefore =
    empty &&
    statistics.booksPerYear.findLast((row) => row.year < journal.year)?.year;
  return (
    <div className="-mt-3.5">
      <p className="max-w-[40em] font-[440] font-serif text-[21px] leading-normal">
        {sentences.filter(Boolean).join(" ")}
      </p>
      {yearBefore && (
        <Link
          from="/journal"
          to="."
          search={(prev) => ({ ...prev, year: yearBefore, kind: undefined })}
          replace
          resetScroll={false}
          className="mt-1 inline-flex min-h-11 items-center font-semibold text-accent-hover underline underline-offset-2"
        >
          {t("shelf.lookBack", { year: yearBefore })}
        </Link>
      )}
    </div>
  );
}

/** In the place of the sentence and the buttons, until the first answer. */
function FiguresLoading() {
  const line = cn("block h-5 rounded-lg bg-segment", lateIn.className);
  // As many lines as the sentence of a usual year takes: five on a phone, four
  // on a tablet, two on a wide window.
  return (
    <div aria-hidden>
      <div className="-mt-3.5 flex max-w-[52rem] flex-col gap-[11.5px] py-[5.75px]">
        {[
          "w-full",
          "w-full lg:hidden",
          "w-full lg:hidden",
          "w-full md:hidden",
          "w-2/3",
        ].map((width, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: they never change
          <span key={at} className={cn(line, width)} style={lateIn.style} />
        ))}
      </div>
      {/* The buttons take two rows on a phone. */}
      <div className="mt-6 h-24 md:h-9 md:touch:h-11">
        <span
          className={cn(line, "h-full w-2/3 max-w-md rounded-3xl")}
          style={lateIn.style}
        />
      </div>
    </div>
  );
}
