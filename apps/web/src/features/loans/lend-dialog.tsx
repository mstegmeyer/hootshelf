import { formatPath, lendNote, todayIso } from "@hootshelf/core";
import { lendSentence } from "@hootshelf/locales/lend-sentence";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { SelectField } from "../../components/ui/select";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { queryKeys } from "../../lib/query-keys";
import { type BookDetail, bookQuery, type CopyDetail } from "../books/queries";
import { heldBook } from "../books/removal";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import type { ContactChoice } from "../contacts/queries";
import { householdQuery, myReadingQuery } from "../reading/queries";
import { refreshLoans } from "./queries";
import { useLoanErrorMessage } from "./use-loan-error-message";

export function useCopyName() {
  const { t } = useTranslation("books");
  return (copy: CopyDetail) =>
    copy.format ? t(`copies.formats.${copy.format}`) : t("copies.copy");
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

function LendForm({
  bookId,
  copyId,
  contact,
  onDone,
}: {
  bookId: string;
  copyId: string;
  /** Who is chosen at first. */
  contact?: ContactChoice;
  onDone: () => void;
}) {
  const { t } = useTranslation(["loans", "common"]);
  const errorMessage = useLoanErrorMessage();
  const queryClient = useQueryClient();
  const [person, setPerson] = useState<ContactChoice | null>(contact ?? null);
  const [startedOn, setStartedOn] = useState(() => todayIso());
  const [dueOn, setDueOn] = useState("");
  const [note, setNote] = useState("");
  const name = useChosenName(person);
  const toast = useToast();

  const lend = useMutation({
    mutationFn: (contact: ContactChoice) =>
      unwrap(
        api.loans.lent.$post({
          json: { copyId, contact, startedOn, dueOn: dueOn || null, note },
        }),
      ),
    onSuccess: async () => {
      await refreshLoans(queryClient);
      toast({ message: t("lend.lentTo", { name }) });
      onDone();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (person && name) lend.mutate(person);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <HouseholdNote bookId={bookId} />
      <PersonPicker label={t("lend.to")} value={person} onChange={setPerson} />
      <Field
        label={t("lend.lentOn")}
        type="date"
        value={startedOn}
        onChange={(event) => setStartedOn(event.target.value)}
        required
      />
      <Field
        label={t("lend.dueOn")}
        type="date"
        value={dueOn}
        min={startedOn}
        onChange={(event) => setDueOn(event.target.value)}
      />
      <Field
        label={t("lend.note")}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={500}
      />
      <FormError>{lend.error && errorMessage(lend.error)}</FormError>
      <DialogFooter>
        <Button type="submit" disabled={!name} pending={lend.isPending}>
          {name ? t("lend.submitTo", { name }) : t("lend.submit")}
        </Button>
        <DialogClose asChild>
          <Button variant="ghost" className="text-accent md:hidden">
            {t("common:form.cancel")}
          </Button>
        </DialogClose>
      </DialogFooter>
    </form>
  );
}

/** Lends one copy; opened from the copy's row on the book page. */
export function LendCopyDialog({
  book,
  copy,
  trigger,
}: {
  book: BookDetail;
  copy: CopyDetail;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["loans", "common"]);
  const copyName = useCopyName();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t("lend.title")} layout="sheet">
        <p className="-mt-4 text-ink-muted text-sm">
          {book.title} · {copyName(copy)}
        </p>
        {open && (
          <LendForm
            bookId={book.id}
            copyId={copy.id}
            onDone={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Finds a book with a copy on the shelf, then lends that copy. */
export function LendBookDialog({
  trigger,
  contact,
}: {
  trigger: ReactNode;
  contact?: ContactChoice;
}) {
  const { t } = useTranslation(["loans", "common"]);
  const [open, setOpen] = useState(false);
  const [bookId, setBookId] = useState<string>();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setBookId(undefined);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t("pick.title")} layout="sheet">
        {bookId ? (
          <ChosenBook
            bookId={bookId}
            contact={contact}
            onChange={() => setBookId(undefined)}
            onDone={() => setOpen(false)}
          />
        ) : (
          <BookSearch onChoose={setBookId} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BookSearch({ onChoose }: { onChoose: (bookId: string) => void }) {
  const { t } = useTranslation("loans");
  const [q, setQ] = useState("");
  const query = q.trim();
  const results = useQuery({
    queryKey: queryKeys.library.lendable(query),
    queryFn: () =>
      unwrap(
        api.books.$get({
          query: { q: query, availability: "shelf", sort: "title", limit: "8" },
        }),
      ),
    enabled: query !== "",
  });
  const { has } = useHeld();
  const items = (results.data?.items ?? []).filter(
    (item) => !has(heldBook(item.id)),
  );

  return (
    <div className="flex flex-col gap-3">
      <Field
        label={t("pick.search")}
        type="search"
        placeholder={t("pick.placeholder")}
        value={q}
        onChange={(event) => setQ(event.target.value)}
        autoComplete="off"
        autoFocus
      />
      {results.isSuccess && items.length === 0 && (
        <p className="text-ink-muted text-sm">{t("pick.noMatches")}</p>
      )}
      {query !== "" && items.length > 0 && (
        <ul className="flex flex-col rounded-xl border border-border">
          {items.map((item) => (
            <li
              key={item.id}
              className="border-border border-t first:border-t-0"
            >
              <button
                type="button"
                onClick={() => onChoose(item.id)}
                className="flex w-full cursor-pointer flex-col px-3.5 py-2.5 text-left hover:bg-raised"
              >
                <span className="font-semibold text-sm">{item.title}</span>
                <span className="text-[13px] text-ink-muted leading-[18px]">
                  {item.authors.join(", ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChosenBook({
  bookId,
  contact,
  onChange,
  onDone,
}: {
  bookId: string;
  contact?: ContactChoice;
  onChange: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation("loans");
  const copyName = useCopyName();
  const { data: book } = useQuery(bookQuery(bookId));
  const available = book?.copies.filter((copy) => !copy.loan) ?? [];
  const [copyId, setCopyId] = useState<string>();
  const chosen = available.find((c) => c.id === copyId) ?? available[0];
  if (!book) return null;

  return (
    <>
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-3">
        <p className="font-semibold text-sm">{book.title}</p>
        <button
          type="button"
          onClick={onChange}
          className="h-9 cursor-pointer font-semibold text-accent text-sm hover:text-accent-hover"
        >
          {t("pick.change")}
        </button>
      </div>
      {available.length > 1 && (
        <SelectField
          label={t("lend.copy")}
          value={chosen?.id}
          onChange={(event) => setCopyId(event.target.value)}
        >
          {available.map((copy) => (
            <option key={copy.id} value={copy.id}>
              {copy.location
                ? `${copyName(copy)} · ${formatPath(copy.location.path)}`
                : copyName(copy)}
            </option>
          ))}
        </SelectField>
      )}
      {chosen && (
        <LendForm
          key={chosen.id}
          bookId={book.id}
          copyId={chosen.id}
          contact={contact}
          onDone={onDone}
        />
      )}
    </>
  );
}
