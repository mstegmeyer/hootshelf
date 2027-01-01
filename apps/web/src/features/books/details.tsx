import {
  actionTimes,
  type BookChange,
  type DetailKey,
  type DetailRow,
  detailBefore,
  detailChange,
  detailDraft,
  detailRows,
  detailStill,
} from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  EditInPlace,
  type EditInPlaceHandle,
  useSaveOnLeaving,
} from "../../components/ui/edit-in-place";
import { FormError } from "../../components/ui/field";
import { PickerPopup } from "../../components/ui/picker";
import { TimeField } from "../../components/ui/time-field";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { outlivesPage } from "../../lib/page-left";
import { instanceQuery } from "../../lib/session";
import { GenreList } from "../genres/genre-list";
import { useGenreName, useSortedGenres } from "../genres/queries";
import { SeriesList } from "../series/series-picker";
import { useBookErrorMessage } from "./book-form";
import { CompareButton, CompareOffer, useCompare } from "./compare-details";
import { LanguageList, otherLanguage } from "./language-select";
import {
  type BookDetail,
  bookQuery,
  type Candidate,
  refreshCatalogue,
} from "./queries";
import { sectionTitle } from "./section-title";

/** A refusal whose words are already the person's. */
class Refusal extends Error {}

const maxLengths: Partial<Record<DetailKey, number>> = {
  title: 500,
  subtitle: 500,
  authors: 200,
  narrators: 200,
  sortAs: 500,
  description: 10_000,
  pageCount: 6,
  publishedYear: 4,
  seriesPosition: 8,
  isbns: 20,
};

type Offer = { before: BookChange; change: BookChange };

/**
 * One book's changes as they are sent: each row alone, one request at a time.
 * What was saved may be taken back.
 */
function useDetailSaves(book: BookDetail) {
  const { t } = useTranslation(["books", "common"]);
  const queryClient = useQueryClient();
  const bookErrorMessage = useBookErrorMessage();
  const toast = useToast();
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const [undos, setUndos] = useState<Partial<Record<DetailKey, Offer>>>({});
  const [errors, setErrors] = useState<Partial<Record<DetailKey, string>>>({});
  const [takenBy, setTakenBy] = useState<string>();

  const latest = () =>
    queryClient.getQueryData(bookQuery(book.id).queryKey) ?? book;
  const inTurn = <T,>(task: () => Promise<T>) => {
    const next = turn.current.then(task);
    turn.current = next.catch(() => {});
    return next;
  };

  const refusal = (error: unknown) =>
    error instanceof Refusal ? error.message : bookErrorMessage(error as Error);

  const send = async (change: BookChange) => {
    try {
      await unwrap(
        api.books[":id"].$patch(
          { param: { id: book.id }, json: change },
          outlivesPage,
        ),
      );
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === "beyond_last_page") {
        const page = Number(error.details.page);
        throw new Refusal(t("detail.readToPage", { page }));
      }
      if (error.code === "isbn_taken") {
        const id = String(error.details.bookId);
        const other = await queryClient.fetchQuery(bookQuery(id));
        setTakenBy(id);
        throw new Refusal(t("detail.isbnOf", { title: other.title }));
      }
      throw error;
    }
    await refreshCatalogue(queryClient);
  };

  const without = <T,>(of: Partial<Record<DetailKey, T>>, key: DetailKey) => {
    const { [key]: _, ...rest } = of;
    return rest as Partial<Record<DetailKey, T>>;
  };

  /** What a typed draft is refused for before it is sent. */
  const check = (key: DetailKey, draft: string) => {
    const typed = detailChange(latest(), key, draft);
    if (!("reason" in typed)) return null;
    return typed.reason === "isbnInvalid"
      ? t("form.isbnInvalid")
      : t(`detail.reason.${typed.reason}`);
  };

  /** `draftNow` is asked in its turn, after what was saved before it. */
  const write = (key: DetailKey, draftNow: () => string) =>
    inTurn(async () => {
      // The sort name goes along, which may have been changed elsewhere.
      if (key === "authors") {
        await queryClient.fetchQuery({ ...bookQuery(book.id), staleTime: 0 });
      }
      const draft = draftNow();
      if (draft === detailDraft(latest(), key)) return;
      const reason = check(key, draft);
      if (reason) throw new Refusal(reason);
      const typed = detailChange(latest(), key, draft);
      if ("reason" in typed) return;
      const before = detailBefore(latest(), key);
      setUndos((all) => without(all, key));
      setErrors((all) => without(all, key));
      await send(typed.change);
      const change =
        key === "series"
          ? {
              ...typed.change,
              seriesPosition: latest().series?.position ?? null,
            }
          : typed.change;
      setUndos((all) => ({ ...all, [key]: { before, change } }));
    });

  /** For what is chosen or taken: a refusal is said below the row. */
  const apply = (key: DetailKey, draftNow: () => string) =>
    write(key, draftNow).catch((error) =>
      setErrors((all) => ({ ...all, [key]: refusal(error) })),
    );

  return {
    latest,
    write,
    apply,
    check,
    refusal,
    errors,
    undos,
    takenBy,
    forgetTaken: () => setTakenBy(undefined),
    expire: (key: DetailKey) => setUndos((all) => without(all, key)),
    undo: (key: DetailKey) => {
      const offer = undos[key];
      if (!offer) return;
      setUndos((all) => without(all, key));
      void inTurn(async () => {
        if (!detailStill(latest(), key, offer.change)) return;
        await send(offer.before);
      }).catch((error) => toast({ message: refusal(error), tone: "error" }));
    },
  };
}

type Saves = ReturnType<typeof useDetailSaves>;

/** The book's details, each changed where it is read. */
export function Details({
  book,
  editable,
}: {
  book: BookDetail;
  editable: boolean;
}) {
  const { t } = useTranslation(["books", "genres", "series", "common"]);
  const format = useFormat();
  const genreName = useGenreName();
  const genres = useSortedGenres();
  const saves = useDetailSaves(book);
  const compare = useCompare(book);
  const { data: instance } = useQuery(instanceQuery);
  const [wantsLength, setWantsLength] = useState(false);

  const labels: Record<DetailKey, string> = {
    title: t("form.title"),
    subtitle: t("form.subtitle"),
    authors: t("form.authors"),
    narrators: t("page.readBy"),
    sortAs: t("detail.sortedUnder"),
    series: t("series:series"),
    seriesPosition: t("series:number"),
    genreId: t("genres:genre"),
    description: t("form.description"),
    pageCount: t("form.pages"),
    duration: t("form.length"),
    publishedYear: t("detail.published"),
    language: t("form.language"),
    isbns: t("details.isbn"),
  };

  const shown = (key: DetailKey, value: DetailRow["value"]) => {
    if (value === null || value === "") return null;
    if (Array.isArray(value)) {
      if (value.length === 0) return null;
      return value.join(key === "isbns" ? " · " : ", ");
    }
    switch (key) {
      case "pageCount":
        return format.number(Number(value));
      case "duration":
        return format.length(Number(value));
      case "language":
        return format.language(String(value)) ?? String(value);
      case "genreId": {
        const genre = genres.find(({ id }) => id === value) ?? book.genre;
        return genre ? genreName(genre) : null;
      }
      default:
        return String(value);
    }
  };

  const rows = detailRows(book);
  if (wantsLength && !rows.some((row) => row.key === "duration")) {
    rows.splice(rows.findIndex((row) => row.key === "pageCount") + 1, 0, {
      group: "edition",
      key: "duration",
      kind: "length",
      value: null,
    });
  }

  const row = ({ key, kind, value, fixed }: DetailRow) => {
    const label = labels[key];
    const text = shown(key, value);
    const offered = compare.offer(key);
    const empty =
      key === "title" || key === "authors" || key === "duration"
        ? undefined
        : t(`detail.empty.${key}`);
    const error = saves.errors[key];
    let field: ReactNode;
    if (!editable || fixed) {
      field = (
        <span className="whitespace-pre-line break-words">
          {text ?? t("details.none")}
          {fixed && (
            <span className="block text-ink-muted">
              {t("detail.fromAudiobook")}
            </span>
          )}
        </span>
      );
    } else if (kind === "names" || kind === "isbns") {
      field = (
        <Names
          rowKey={key}
          label={label}
          empty={empty}
          names={value as string[]}
          saves={saves}
        />
      );
    } else if (kind === "series" || kind === "genre" || kind === "language") {
      field = (
        <Picked
          kind={kind}
          label={label}
          value={String(value ?? "")}
          text={text}
          empty={empty ?? ""}
          onPick={(next) => void saves.apply(key, () => next)}
          saves={saves}
        />
      );
    } else if (kind === "length") {
      field = (
        <LengthValue
          label={label}
          text={text}
          value={value as number | null}
          startOpen={value === null}
          onSave={(ms) => {
            // Its row stays, with the focus on it.
            setWantsLength(true);
            void saves.apply(key, () => String(ms ?? ""));
          }}
        />
      );
    } else {
      field = (
        <Value
          label={label}
          value={detailDraft(book, key)}
          text={text}
          empty={empty}
          emptyMessage={
            key === "title" ? t("detail.reason.noTitle") : undefined
          }
          maxLength={maxLengths[key] ?? 500}
          multiline={kind === "multiline"}
          inputMode={
            kind === "number" || kind === "year"
              ? "numeric"
              : kind === "position"
                ? "decimal"
                : undefined
          }
          check={(draft) => saves.check(key, draft)}
          save={(draft) => saves.write(key, () => draft)}
          reason={saves.refusal}
        />
      );
    }

    return (
      <Row key={key} label={label}>
        <div className="flex flex-wrap items-start gap-x-2">
          <div className="min-w-0 flex-[1_1_8rem]">{field}</div>
          {saves.undos[key] && editable && (
            <Undo
              key={JSON.stringify(saves.undos[key])}
              about={label}
              onPress={() => saves.undo(key)}
              onOver={() => saves.expire(key)}
            />
          )}
        </div>
        <FormError>{error}</FormError>
        {key === "isbns" && saves.takenBy && (
          <Link to="/books/$bookId" params={{ bookId: saves.takenBy }}>
            {t("edit.openOther")}
          </Link>
        )}
        {offered !== undefined && editable && (
          <CompareOffer
            label={label}
            compare={compare}
            value={shown(key, offered) ?? String(offered)}
            onTake={() =>
              void saves.apply(key, () =>
                Array.isArray(offered) ? offered.join("\n") : String(offered),
              )
            }
            onKeep={() => compare.keep(key)}
          />
        )}
      </Row>
    );
  };

  const group = (name: DetailRow["group"], title: string, more?: ReactNode) => (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold text-sm">{title}</h3>
      <dl className="grid grid-cols-[minmax(0,6.875rem)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm leading-5 md:grid-cols-[minmax(0,8.75rem)_minmax(0,1fr)]">
        {rows.filter((each) => each.group === name).map(row)}
        {more}
      </dl>
    </div>
  );

  return (
    <section aria-labelledby="details-title" className="flex flex-col gap-4">
      <h2 id="details-title" className={sectionTitle}>
        {t("details.title")}
      </h2>
      {group("work", t("detail.work"))}
      {group(
        "edition",
        t("detail.edition"),
        <>
          <Row label={t("details.added")}>
            {book.createdBy
              ? t("details.addedBy", {
                  date: format.date(book.createdAt),
                  name: book.createdBy.name,
                })
              : format.date(book.createdAt)}
          </Row>
          <Row label={t("details.metadata")}>
            {book.sources.length > 0
              ? format.list(
                  book.sources.map((source) =>
                    t(`sources.${source as Candidate["sources"][number]}`),
                  ),
                )
              : t("details.manual")}
          </Row>
        </>,
      )}
      {editable && !rows.some((each) => each.key === "duration") && (
        <Button
          variant="ghost"
          size="small"
          onClick={() => setWantsLength(true)}
          className="self-start"
        >
          <Plus aria-hidden size={15} />
          {t("form.addLength")}
        </Button>
      )}
      {/* The catalogues are asked by the saved ISBNs. */}
      {editable &&
        book.isbns.length > 0 &&
        instance?.capabilities.compareDetails && (
          <CompareButton compare={compare} />
        )}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div data-row className="col-span-2 grid grid-cols-subgrid">
      <dt className="break-words text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words tabular-nums">{children}</dd>
    </div>
  );
}

const usePressLabel = () => {
  const { t } = useTranslation("books");
  return (label: string, value: string) =>
    `${label}, ${value}. ${t("detail.changes")}`;
};

const valueClass = "touch:min-h-8";
const emptyClass = "text-ink-muted";

function Value({
  label,
  value,
  text,
  empty,
  ...props
}: Omit<
  ComponentProps<typeof EditInPlace>,
  "label" | "pressLabel" | "shown"
> & { label: string; text: string | null }) {
  const pressLabel = usePressLabel();
  return (
    <EditInPlace
      {...props}
      label={label}
      value={value}
      empty={empty}
      shown={text ?? undefined}
      pressLabel={pressLabel(label, text ?? empty ?? "")}
      className={`${valueClass} whitespace-pre-line ${value ? "" : emptyClass}`}
    />
  );
}

/** Names or ISBNs, each changed or taken out on its own, and one to add. */
function Names({
  rowKey,
  label,
  empty,
  names,
  saves,
}: {
  rowKey: DetailKey;
  label: string;
  empty: string | undefined;
  names: string[];
  saves: Saves;
}) {
  const { t } = useTranslation("books");
  const pressLabel = usePressLabel();
  const add = useRef<EditInPlaceHandle>(null);
  const list = () =>
    detailDraft(saves.latest(), rowKey).split("\n").filter(Boolean);
  const replaced = (name: string, text: string) => () =>
    list()
      .map((each) => (each === name ? text : each))
      .filter(Boolean)
      .join("\n");
  const added = (text: string) => () =>
    [...list(), text].filter(Boolean).join("\n");
  const common = {
    label,
    maxLength: maxLengths[rowKey] ?? 200,
    reason: saves.refusal,
    onClose: rowKey === "isbns" ? saves.forgetTaken : undefined,
  };

  return (
    <ul className="flex flex-wrap items-center gap-1.5">
      {names.map((name) => (
        <li
          key={name}
          className="flex max-w-full items-center rounded-round bg-chip py-0.5 pr-0.5 pl-2.5"
        >
          <EditInPlace
            {...common}
            value={name}
            empty=""
            pressLabel={pressLabel(label, name)}
            check={(text) => saves.check(rowKey, replaced(name, text)())}
            save={(text) => saves.write(rowKey, replaced(name, text))}
          />
          <button
            type="button"
            aria-label={t("detail.removeName", { name })}
            onClick={() => {
              add.current?.focus();
              void saves.apply(rowKey, replaced(name, ""));
            }}
            className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-muted touch:size-8 hover:bg-chip-hover hover:text-ink"
          >
            <X aria-hidden size={13} />
          </button>
        </li>
      ))}
      <li className="max-w-full">
        <EditInPlace
          {...common}
          ref={add}
          value=""
          empty={t("detail.addName")}
          shown={
            <span className="flex items-center gap-1 px-1.5 text-accent">
              <Plus aria-hidden size={14} />
              {t("detail.addName")}
            </span>
          }
          pressLabel={pressLabel(
            label,
            names.length > 0 ? t("detail.addName") : (empty ?? ""),
          )}
          check={(text) => saves.check(rowKey, added(text)())}
          save={(text) => saves.write(rowKey, added(text))}
          className={valueClass}
        />
      </li>
    </ul>
  );
}

/** A value picked from a list that opens out of it. */
function Picked({
  kind,
  label,
  value,
  text,
  empty,
  onPick,
  saves,
}: {
  kind: "series" | "genre" | "language";
  label: string;
  value: string;
  text: string | null;
  empty: string;
  onPick: (value: string) => void;
  saves: Saves;
}) {
  const { t } = useTranslation("books");
  const pressLabel = usePressLabel();
  const [open, setOpen] = useState(false);
  const [asksCode, setAsksCode] = useState(false);
  const wantsCode = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pick = (next: string) => {
    setOpen(false);
    onPick(next);
  };

  if (asksCode) {
    return (
      <EditInPlace
        label={t("form.languageCode")}
        pressLabel={pressLabel(label, text ?? empty)}
        value={value}
        empty=""
        startOpen
        maxLength={50}
        save={(code) => saves.write("language", () => code)}
        reason={saves.refusal}
        onClose={(hadFocus) => {
          flushSync(() => setAsksCode(false));
          if (hadFocus) trigger.current?.focus();
        }}
      />
    );
  }

  return (
    <PickerPopup
      title={label}
      open={open}
      onOpenChange={setOpen}
      // The field comes once the list has given the focus back.
      closeFocus={() => {
        if (!wantsCode.current) return null;
        wantsCode.current = false;
        setAsksCode(true);
        return trigger.current;
      }}
      trigger={
        <button
          ref={trigger}
          type="button"
          aria-label={pressLabel(label, text ?? empty)}
          className={`${valueClass} max-w-full cursor-pointer break-words rounded-lg text-left hover:bg-chip ${text ? "" : emptyClass}`}
        >
          {text ?? empty}
        </button>
      }
    >
      {kind === "series" ? (
        <SeriesList value={value} onChoose={pick} />
      ) : kind === "genre" ? (
        <GenreList
          mode="choose"
          value={value}
          onChoose={(id) => pick(id ?? "")}
        />
      ) : (
        <LanguageList
          value={value}
          own={value}
          onChange={(code) => {
            if (code !== otherLanguage) return pick(code);
            wantsCode.current = true;
            setOpen(false);
          }}
        />
      )}
    </PickerPopup>
  );
}

/** The length of a book without an audiobook, in hours and minutes. */
function LengthValue({
  label,
  text,
  value,
  startOpen,
  onSave,
}: {
  label: string;
  text: string | null;
  value: number | null;
  startOpen: boolean;
  onSave: (ms: number | null) => void;
}) {
  const { t } = useTranslation("books");
  const pressLabel = usePressLabel();
  const [draft, setDraft] = useState<{ ms: number | null } | undefined>(
    startOpen ? { ms: value } : undefined,
  );
  const button = useRef<HTMLButtonElement>(null);
  const isDone = useRef(false);
  const close = (save: boolean) => {
    if (!draft || isDone.current) return;
    isDone.current = true;
    if (save && draft.ms !== value) onSave(draft.ms);
    flushSync(() => setDraft(undefined));
  };
  useSaveOnLeaving(() => {
    if (draft && !isDone.current && draft.ms !== value) {
      isDone.current = true;
      onSave(draft.ms);
    }
  });

  if (!draft) {
    return (
      <button
        ref={button}
        type="button"
        aria-label={pressLabel(label, text ?? t("form.addLength"))}
        onClick={() => {
          isDone.current = false;
          setDraft({ ms: value });
        }}
        className={`${valueClass} cursor-text rounded-lg text-left hover:bg-chip`}
      >
        {text ?? <span className={emptyClass}>{t("form.addLength")}</span>}
      </button>
    );
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it hears its fields
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close(true);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        close(event.key === "Enter");
        button.current?.focus();
      }}
    >
      <TimeField
        label={label}
        hint={t("form.lengthHint")}
        value={draft.ms}
        onChange={(ms) => setDraft({ ms })}
        autoFocus
      />
    </div>
  );
}

function Undo({
  about,
  onPress,
  onOver,
}: {
  about: string;
  onPress: () => void;
  onOver: () => void;
}) {
  const { t } = useTranslation("common");
  const button = useRef<HTMLButtonElement>(null);
  const over = useRef(onOver);
  over.current = onOver;
  /** The focus that was here goes back to the value. */
  const leaveFocus = () => {
    if (document.activeElement !== button.current) return;
    button.current
      ?.closest("[data-row]")
      ?.querySelector<HTMLElement>("dd button")
      ?.focus();
  };
  const leave = useRef(leaveFocus);
  leave.current = leaveFocus;
  useEffect(() => {
    const timer = setTimeout(() => {
      leave.current();
      over.current();
    }, actionTimes.undo);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Button
      ref={button}
      variant="ghost"
      size="small"
      aria-label={t("action.about", { word: t("action.undo"), about })}
      onClick={() => {
        button.current?.focus();
        leaveFocus();
        onPress();
      }}
    >
      {t("action.undo")}
    </Button>
  );
}
