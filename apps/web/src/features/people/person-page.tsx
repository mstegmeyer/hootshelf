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
import { HeldRow } from "../../components/ui/held-row";
import { LoadMore } from "../../components/ui/load-more";
import { ApiError, api, unwrap } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { type HeldKey, useHeld } from "../../lib/held";
import { invalidate, invalidateHeld, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { useToday } from "../../lib/use-today";
import { heldBook } from "../books/removal";
import { type Contact, contactsQuery } from "../contacts/queries";
import { withKept } from "../loans/kept-loans";
import { LendBookDialog } from "../loans/lend-dialog";
import { type Loan, loansQuery } from "../loans/queries";
import { type Kept, useKept } from "../loans/use-kept";
import { EditInPlace } from "./edit-in-place";
import { LoanRow } from "./loan-row";
import { ReturnedList, useReturned } from "./returned-list";
import { Section, SectionError } from "./section";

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
  return (
    <>
      <PageHeader
        title={<Name person={person} />}
        actions={
          <LendBookDialog
            contact={{ id: person.id }}
            trigger={
              <Button>
                <HandHelping aria-hidden size={18} />
                {t("person.lend", { name: person.name })}
              </Button>
            }
          />
        }
      />
      <div className="flex flex-col gap-10">
        <Open of={of} kept={kept} />
        {(returned.loans.length > 0 || returned.query.isLoadingError) && (
          <Section title={t("loans:sections.returned")}>
            <ReturnedList {...returned} />
          </Section>
        )}
        {!person.lastLoanOn && <Delete person={person} />}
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
      label={t("contacts:renameTitle", { name: person.name })}
      save={async (name) => {
        await unwrap(
          api.contacts[":id"].$patch({
            param: { id: person.id },
            json: { name },
          }),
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
function Open({ of, kept }: { of: { contactId: string }; kept: Kept }) {
  const { t } = useTranslation(["people", "loans"]);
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
  const queries = [lent, borrowed];
  if (queries.some((query) => query.isLoadingError)) {
    return <SectionError queries={queries} />;
  }
  if (loans.length === 0) return null;
  return (
    <Section title={t("away.title")}>
      <ul>
        {loans.map((loan) => (
          <LoanRow key={loan.id} loan={loan} among={loans} kept={kept} />
        ))}
      </ul>
      {queries.map((query, index) => (
        <LoadMore
          // biome-ignore lint/suspicious/noArrayIndexKey: always these two
          key={index}
          list={query}
          className="self-start"
        >
          {t("loans:loadMore")}
        </LoadMore>
      ))}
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
      <Button variant="danger" onClick={remove}>
        <Trash2 aria-hidden size={18} />
        {t("person.delete", { name: person.name })}
      </Button>
    </HeldRow>
  );
}
