import { maxContactName } from "@hootshelf/core";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Navigate } from "@tanstack/react-router";
import { HandHelping, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NotFoundPage } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { EditInPlace } from "../../components/ui/edit-in-place";
import { HeldRow } from "../../components/ui/held-row";
import { LoadMore } from "../../components/ui/load-more";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { type HeldKey, useHeld } from "../../lib/held";
import { outlivesPage } from "../../lib/page-left";
import { invalidate, invalidateHeld, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { useToday } from "../../lib/use-today";
import { heldBook } from "../books/removal";
import { type Contact, contactsQuery } from "../contacts/queries";
import { withKept } from "../loans/kept-loans";
import { LendButton, useLend } from "../loans/lend-panel";
import { useLoanSheet } from "../loans/loan-sheet";
import { type Loan, loansQuery } from "../loans/queries";
import { type Kept, useKept } from "../loans/use-kept";
import { LoanRow } from "./loan-row";
import { ReturnedList, useReturned } from "./returned-list";
import { isAwaited, Section, SectionError, useOnce } from "./section";

const heldContact = (id: string): HeldKey => `contact:${id}`;

/** Somebody outside the household, whom we lend to or borrow from. */
export function PersonPage({ contactId }: { contactId: string }) {
  const contacts = useQuery(contactsQuery);
  const { has } = useHeld();
  const person = contacts.data?.find(({ id }) => id === contactId);
  // Deleted here, the page has nothing left to show. Deleted elsewhere, it says
  // that it does not exist.
  const [wasDeletedHere, setDeletedHere] = useState(false);
  if (has(heldContact(contactId)) && !wasDeletedHere) setDeletedHere(true);
  if (!person) {
    if (contacts.isLoadingError) return <SectionError queries={[contacts]} />;
    if (!contacts.data) return null;
    return wasDeletedHere ? (
      <Navigate to="/people" replace />
    ) : (
      <NotFoundPage />
    );
  }
  return <Person person={person} />;
}

function Person({ person }: { person: Contact }) {
  const { t } = useTranslation(["people", "contacts", "loans"]);
  useDocumentTitle(person.name);
  const kept = useKept();
  const of = { contactId: person.id };
  const returned = useReturned(of, kept.loans);
  const open = useOpen(of, kept);
  const { has } = useHeld();
  const lend = useLend();
  // What comes in above would push the rest away from under a finger.
  const showsReturned = useOnce(!open.queries.some(isAwaited));
  const showsDelete = useOnce(showsReturned && !isAwaited(returned.query));
  return (
    <>
      <PageHeader
        title={<Name person={person} />}
        titleName={person.name}
        actions={
          // Keeps its room, or "Undo" moves under the finger.
          <div className={cn(has(heldContact(person.id)) && "invisible")}>
            <LendButton
              lend={lend}
              contact={{ id: person.id }}
              label={t("person.lend", { name: person.name })}
              icon={<HandHelping aria-hidden size={18} className="shrink-0" />}
              className="max-w-full [overflow-wrap:anywhere]"
            />
          </div>
        }
      />
      <div className="flex flex-col gap-10">
        <Open {...open} kept={kept} />
        {showsReturned &&
          (returned.loans.length > 0 || returned.query.isLoadingError) && (
            <Section title={t("loans:sections.returned")}>
              <ReturnedList {...returned} />
            </Section>
          )}
        {showsDelete && !person.lastLoanOn && <Delete person={person} />}
      </div>
    </>
  );
}

function Name({ person }: { person: Contact }) {
  const { t } = useTranslation(["people", "contacts"]);
  const queryClient = useQueryClient();
  return (
    <EditInPlace
      value={person.name}
      className="touch:min-h-11"
      label={t("contacts:renameTitle", { name: person.name })}
      pressLabel={t("person.renamePress", { name: person.name })}
      maxLength={maxContactName}
      emptyMessage={t("person.nameEmpty")}
      save={async (name) => {
        await unwrap(
          api.contacts[":id"].$patch(
            { param: { id: person.id }, json: { name } },
            outlivesPage,
          ),
        );
        await invalidate(queryClient, "contacts");
      }}
      reason={(error, name) =>
        error instanceof ApiError && error.code === "contact_exists"
          ? t("person.exists", { name })
          : undefined
      }
    />
  );
}

/** What they have of ours, and we of theirs. */
function useOpen(of: { contactId: string }, kept: Kept) {
  const lent = useInfiniteQuery(loansQuery("lent", of));
  const borrowed = useInfiniteQuery(loansQuery("borrowed", of));
  const today = useToday();
  const { has } = useHeld();
  const isTheirs = (loan: Loan) => loan.contact.id === of.contactId;
  const loans = (["lent", "borrowed"] as const).flatMap((list) => {
    const query = list === "lent" ? lent : borrowed;
    return withKept(
      list,
      (query.data?.pages.flatMap((page) => page.items) ?? []).filter(
        (loan) => !has(heldBook(loan.book.id)),
      ),
      kept.loans.filter(isTheirs),
      today,
    );
  });
  return { queries: [lent, borrowed], loans };
}

function Open({
  queries,
  loans,
  kept,
}: ReturnType<typeof useOpen> & { kept: Kept }) {
  const { t } = useTranslation(["people", "loans"]);
  const sheet = useLoanSheet();
  if (queries.some((query) => query.isLoadingError)) {
    return <SectionError queries={queries} />;
  }
  // The borrowed ones stand under the lent ones, which may be the later answer.
  if (queries.some(isAwaited)) return null;
  // The sheet stays for a loan that was the last one.
  if (loans.length === 0) return sheet.element;
  return (
    <Section title={t("away.title")}>
      <ul className="rounded-card bg-raised py-1">
        {loans.map((loan) => (
          <LoanRow
            key={loan.id}
            loan={loan}
            among={loans}
            kept={kept}
            onOpen={sheet.open}
          />
        ))}
      </ul>
      {queries.map((query, index) => (
        <LoadMore
          // biome-ignore lint/suspicious/noArrayIndexKey: always these two
          key={index}
          list={query}
          className="self-start"
          label={`${t("loans:loadMore")}: ${t(
            index === 0 ? "loans:sections.lent" : "loans:sections.borrowed",
          )}`}
        >
          {t("loans:loadMore")}
        </LoadMore>
      ))}
      {sheet.element}
    </Section>
  );
}

/** Offered only where no loan names them: the server refuses otherwise. */
function Delete({ person }: { person: Contact }) {
  const { t } = useTranslation(["people", "contacts"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const { hold } = useHeld();
  const held = heldContact(person.id);
  const remove = () =>
    hold({
      keys: [held],
      name: person.name,
      send: (init) =>
        unwrap(
          api.contacts[":id"].$delete({ param: { id: person.id } }, { init }),
        ),
      refresh: () =>
        invalidateHeld(queryClient, "contacts", queryKeys.contacts.all),
      errorMessage: (error) =>
        error instanceof ApiError && error.code === "contact_has_loans"
          ? t("contacts:hasLoans")
          : errorMessage(error),
    });
  return (
    <HeldRow
      as="div"
      held={held}
      label={t("contacts:deleted", { name: person.name })}
    >
      <Button
        variant="danger"
        onClick={remove}
        className="[overflow-wrap:anywhere]"
      >
        <Trash2 aria-hidden size={18} className="shrink-0" />
        {t("person.delete", { name: person.name })}
      </Button>
    </HeldRow>
  );
}
