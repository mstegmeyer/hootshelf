import {
  actionTimes,
  formatPath,
  fromIsoDate,
  lendDays,
  lendNote,
  todayIso,
} from "@hootshelf/core";
import { lendSentence } from "@hootshelf/locales/lend-sentence";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { Field } from "../../components/ui/field";
import { Pill } from "../../components/ui/pill";
import { useAction } from "../../components/ui/use-action";
import { ApiError, api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { queryKeys } from "../../lib/query-keys";
import { BookCover } from "../books/book-cover";
import { type BookDetail, bookQuery, type CopyDetail } from "../books/queries";
import { heldBook, heldCopy } from "../books/removal";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import type { ContactChoice } from "../contacts/queries";
import { householdQuery, myReadingQuery } from "../reading/queries";
import { type Loan, refreshLoans } from "./queries";
import { Overtaken } from "./return-button";
import { CameBack, undoLend } from "./undo-lend";
import { useLoanErrorMessage } from "./use-loan-error-message";

const booksShown = 8;

export function useCopyName() {
  const { t } = useTranslation("books");
  return (copy: CopyDetail) =>
    copy.format ? t(`copies.formats.${copy.format}`) : t("copies.copy");
}

/**
 * The window to lend in, and the button's Undo afterwards: a `LendButton` for
 * it opens the one and offers the other.
 */
export function useLend() {
  const { t } = useTranslation(["loans", "today"]);
  const queryClient = useQueryClient();
  const errorMessage = useLoanErrorMessage();
  const [open, setOpen] = useState(false);
  const made = useRef<Loan>(null);
  const place = useRef<HTMLDivElement>(null);
  const said = (loan: Loan) =>
    t("lend.hasBook", { name: loan.contact.name, title: loan.book.title });
  const action = useAction({
    run: async () => made.current as Loan,
    undo: async (loan) => {
      await undoLend(loan);
      await refreshLoans(queryClient);
    },
    isFinal: (error) => error instanceof Overtaken || error instanceof CameBack,
    errorMessage: (error) => {
      if (error instanceof Overtaken) return t("today:needs.changed");
      if (error instanceof CameBack) return t("lend.cameBack");
      return errorMessage(error);
    },
    gone: (undo) => ({ message: said(made.current as Loan), undo }),
    // The button that takes this one's place takes its focus.
    settled: () => {
      if (!place.current?.contains(document.activeElement)) return;
      setTimeout(() => {
        if (document.activeElement === document.body) {
          place.current?.querySelector("button")?.focus();
        }
      });
    },
  });

  return {
    action,
    open,
    setOpen,
    place,
    name: made.current?.contact.name ?? "",
    /** While true the button has to stay, whatever the book says by now. */
    isBusy: open || action.phase !== "idle",
    made(loan: Loan) {
      made.current = loan;
      action.press();
    },
  };
}

export function LendButton({
  lend,
  book,
  copyId,
  contact,
  label,
  icon,
  variant,
  size,
  className,
}: {
  lend: ReturnType<typeof useLend>;
  /** Without one the window first asks which book. */
  book?: BookDetail;
  copyId?: string;
  /** Who is chosen at first. */
  contact?: ContactChoice;
  label: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary";
  size?: "small" | "usual";
  className?: string;
}) {
  const { t } = useTranslation("loans");
  const { action } = lend;
  return (
    <div ref={lend.place} className="flex min-w-0 flex-col items-start gap-1">
      <ActionButton
        action={{
          ...action,
          press: () =>
            action.phase === "idle" ? lend.setOpen(true) : action.press(),
        }}
        words={{ idle: label, done: t("lend.has", { name: lend.name }) }}
        icon={icon}
        variant={variant}
        size={size}
        className={className}
      />
      <ActionReason action={action} />
      <Dialog open={lend.open} onOpenChange={lend.setOpen}>
        <LendWindow
          book={book}
          copyId={copyId}
          contact={contact}
          onLent={lend.made}
          onDone={() => lend.setOpen(false)}
        />
      </Dialog>
    </div>
  );
}

function LendWindow({
  book,
  copyId,
  contact,
  onLent,
  onDone,
}: {
  book?: BookDetail;
  copyId?: string;
  contact?: ContactChoice;
  onLent: (loan: Loan) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation("loans");
  const [picked, setPicked] = useState<{ id: string; title: string }>();
  const chosen = book ?? picked;
  return (
    <DialogContent
      title={
        chosen
          ? t("lend.titleOf", { title: chosen.title })
          : t("lend.whichBook")
      }
      layout="sheet"
    >
      <LendPanel
        book={chosen}
        copyId={copyId}
        contactId={contact && "id" in contact ? contact.id : undefined}
        onChoose={setPicked}
        onOtherBook={book ? undefined : () => setPicked(undefined)}
        onLent={onLent}
        onDone={onDone}
      />
    </DialogContent>
  );
}

/** Lends a book: to a face, then until a day. */
function LendPanel({
  book,
  copyId,
  contactId,
  onChoose,
  onOtherBook,
  onLent,
  onDone,
}: {
  book?: { id: string };
  copyId?: string;
  contactId?: string;
  onChoose: (book: { id: string; title: string }) => void;
  /** Leads back to the books, where this one was chosen there. */
  onOtherBook?: () => void;
  onLent: (loan: Loan) => void;
  onDone: () => void;
}) {
  // Kept while another book is chosen.
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState<ContactChoice | null>(
    contactId ? { id: contactId } : null,
  );
  const [term, setTerm] = useState(2);
  const [pickedDay, setPickedDay] = useState<string>();
  const [note, setNote] = useState<string>();

  if (!book) {
    return (
      <WhichBook search={search} onSearch={setSearch} onChoose={onChoose} />
    );
  }
  return (
    <LendBook
      key={book.id}
      bookId={book.id}
      copyId={copyId}
      person={person}
      onPerson={setPerson}
      term={term}
      onTerm={setTerm}
      pickedDay={pickedDay}
      onPickedDay={setPickedDay}
      note={note}
      onNote={setNote}
      onOtherBook={onOtherBook}
      onLent={onLent}
      onDone={onDone}
    />
  );
}

function WhichBook({
  search,
  onSearch,
  onChoose,
}: {
  search: string;
  onSearch: (search: string) => void;
  onChoose: (book: { id: string; title: string }) => void;
}) {
  const { t } = useTranslation("loans");
  const q = search.trim();
  const results = useQuery({
    queryKey: queryKeys.library.lendable(q),
    queryFn: () =>
      unwrap(
        api.books.$get({
          query: {
            q: q || undefined,
            availability: "shelf",
            sort: "added",
            limit: String(booksShown),
          },
        }),
      ),
    placeholderData: (previous) => previous,
  });
  const { has } = useHeld();
  const books = (results.data?.items ?? []).filter(
    (item) => !has(heldBook(item.id)),
  );

  return (
    <div className="flex flex-col gap-4">
      <Field
        label={t("pick.search")}
        type="search"
        placeholder={t("pick.placeholder")}
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        autoComplete="off"
        autoFocus
      />
      {results.isSuccess && books.length === 0 && (
        <p className="text-ink-muted text-sm">{t("pick.noMatches")}</p>
      )}
      <ul className="grid grid-cols-4 justify-items-center gap-3">
        {books.map((book) => (
          <li key={book.id}>
            <button
              type="button"
              aria-label={[book.title, book.authors.join(", ")]
                .filter(Boolean)
                .join(", ")}
              onClick={() => onChoose({ id: book.id, title: book.title })}
              className="cursor-pointer rounded-md"
            >
              <BookCover
                id={book.id}
                title={book.title}
                authors={book.authors}
                imageUrl={book.thumbnailUrl}
                size="small"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Who in the household is reading or wants the book; information only. */
function HouseholdNote({ bookId }: { bookId: string }) {
  const { t } = useTranslation("loans");
  const format = useFormat();
  const { data: mine } = useQuery(myReadingQuery(bookId));
  const { data: members } = useQuery(householdQuery(bookId));
  const note = lendNote(mine?.current, members ?? []);
  if (!note) return null;

  return (
    <p className="text-ink-muted text-sm">{lendSentence(note, t, format)}</p>
  );
}

/** Lent by somebody else since the window opened. */
class JustLent extends Error {}

function LendBook({
  bookId,
  copyId: askedCopy,
  person,
  onPerson,
  term,
  onTerm,
  pickedDay,
  onPickedDay,
  note,
  onNote,
  onOtherBook,
  onLent,
  onDone,
}: {
  bookId: string;
  copyId?: string;
  person: ContactChoice | null;
  onPerson: (person: ContactChoice) => void;
  term: number;
  onTerm: (term: number) => void;
  pickedDay: string | undefined;
  onPickedDay: (day: string) => void;
  note: string | undefined;
  onNote: (note: string) => void;
  onOtherBook?: () => void;
  onLent: (loan: Loan) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation(["loans", "common"]);
  const format = useFormat();
  const queryClient = useQueryClient();
  const errorMessage = useLoanErrorMessage();
  const copyName = useCopyName();
  const { has } = useHeld();
  const { data: book } = useQuery(bookQuery(bookId));
  const [chosenCopy, setCopyId] = useState(askedCopy);
  const copyId =
    chosenCopy ??
    book?.copies.find((copy) => !copy.loan && !has(heldCopy(copy.id)))?.id;
  const [wasAsked, setAsked] = useState(false);
  const [isLent, setLent] = useState(false);
  const name = useChosenName(person);
  const faces = useRef<HTMLDivElement>(null);
  const close = useRef(onDone);
  close.current = onDone;
  const focusFace = () => {
    const picker = faces.current;
    (
      picker?.querySelector<HTMLElement>('[aria-pressed="true"]') ??
      picker?.querySelector<HTMLElement>("button, input")
    )?.focus();
  };

  // The cover that was pressed is gone, and the focus with it.
  const cameFromBooks = !!onOtherBook;
  const isLoaded = !!book;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the book is there
  useEffect(() => {
    if (cameFromBooks && isLoaded) focusFace();
  }, [isLoaded]);

  useEffect(() => {
    if (!isLent) return;
    const closing = setTimeout(() => close.current(), actionTimes.done);
    return () => clearTimeout(closing);
  }, [isLent]);

  const days = lendDays(todayIso());
  const picked = pickedDay ?? days[2];
  const dueOn = term === days.length ? picked || null : (days[term] ?? null);
  const terms = [
    t("lend.noDay"),
    t("lend.weeks", { count: 2 }),
    t("lend.weeks", { count: 4 }),
    t("lend.pickDay"),
  ];

  const lend = useAction({
    run: async () => {
      if (!person || !copyId) return;
      let loan: Loan;
      try {
        loan = await unwrap(
          api.loans.lent.$post({
            json: {
              copyId,
              contact: person,
              startedOn: todayIso(),
              dueOn,
              note,
            },
          }),
        );
      } catch (error) {
        if (!(error instanceof ApiError && error.code === "copy_lent")) {
          throw error;
        }
        const { items } = await unwrap(
          api.loans.lent.$get({ query: { copyId, limit: "1" } }),
        );
        void refreshLoans(queryClient);
        const to = items[0]?.contact.name;
        throw to ? new JustLent(to) : error;
      }
      setLent(true);
      onLent(loan);
      void refreshLoans(queryClient);
    },
    errorMessage: (error) =>
      error instanceof JustLent
        ? t("lend.justLent", { name: error.message })
        : errorMessage(error),
  });

  if (!book) return null;

  const copies = book.copies.filter(
    (copy) => copy.id === copyId || (!copy.loan && !has(heldCopy(copy.id))),
  );
  const place = copies.find((copy) => copy.id === copyId)?.location;
  const press = () => {
    if (name) {
      lend.press();
      return;
    }
    setAsked(true);
    focusFace();
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="-mt-2 flex items-center gap-3">
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          imageUrl={book.thumbnailUrl}
          size="spine"
        />
        <p className="min-w-0 flex-1 text-ink-muted text-sm">
          {place && t("lend.placeKept", { place: formatPath(place.path) })}
        </p>
        {onOtherBook && (
          <Button variant="ghost" size="small" onClick={onOtherBook}>
            {t("pick.change")}
          </Button>
        )}
      </div>
      <HouseholdNote bookId={bookId} />
      {!copyId && <p className="text-ink-muted text-sm">{t("pick.noCopy")}</p>}
      {copies.length > 1 && (
        <Choices label={t("lend.whichOne")}>
          {copies.map((copy) => (
            <Pill
              key={copy.id}
              pressed={copy.id === copyId}
              onClick={() => setCopyId(copy.id)}
            >
              {[copyName(copy), copy.location && formatPath(copy.location.path)]
                .filter(Boolean)
                .join(" · ")}
            </Pill>
          ))}
        </Choices>
      )}
      <div ref={faces}>
        <PersonPicker
          label={t("lend.who")}
          value={person}
          onChange={onPerson}
        />
      </div>
      <Choices label={t("lend.when")}>
        {terms.map((label, index) => (
          <Pill
            key={label}
            pressed={index === term}
            onClick={() => onTerm(index)}
          >
            {label}
          </Pill>
        ))}
      </Choices>
      {term === days.length && (
        <Field
          label={t("edit.dueOn")}
          type="date"
          value={picked}
          min={todayIso()}
          onChange={(event) => onPickedDay(event.target.value)}
        />
      )}
      {dueOn && (
        <p className="text-ink-muted text-sm">
          {t("lend.dueBack", { date: format.date(fromIsoDate(dueOn)) })}
        </p>
      )}
      {note === undefined ? (
        <Button
          variant="ghost"
          size="small"
          className="self-start"
          onClick={() => onNote("")}
        >
          {t("lend.addNote")}
        </Button>
      ) : (
        <Field
          label={t("lend.note")}
          value={note}
          onChange={(event) => onNote(event.target.value)}
          maxLength={500}
          autoFocus
        />
      )}
      <DialogFooter>
        {copyId && (
          <ActionButton
            action={{ ...lend, press }}
            words={{
              idle: name
                ? t("lend.submitTo", { name })
                : t(wasAsked ? "lend.choose" : "lend.lendIt"),
              done: t("lend.has", { name: name ?? "" }),
            }}
          />
        )}
        <DialogClose asChild>
          <Button variant="ghost" className="text-accent md:hidden">
            {t("common:form.cancel")}
          </Button>
        </DialogClose>
      </DialogFooter>
      <ActionReason action={lend} />
    </div>
  );
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold text-[13px] leading-[18px]">
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}
