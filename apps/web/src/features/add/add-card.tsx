import {
  addWords,
  fold,
  todayIso,
  whereItStands,
  whichBook,
  wrongFields,
} from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { Switch } from "../../components/ui/switch";
import { useToast } from "../../components/ui/toast";
import { useAction } from "../../components/ui/use-action";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { fromCandidate, keepsStatus, useAddBook } from "../books/add-book-flow";
import { BookCover } from "../books/book-cover";
import {
  BookForm,
  type BookFormParts,
  type BookFormValues,
  useBookErrorMessage,
} from "../books/book-form";
import { CopyFormatPills } from "../books/copy-format";
import { coverPreview } from "../books/cover-file";
import {
  CoverButton,
  CoverPicker,
  type PickedCover,
} from "../books/cover-picker";
import type { OwnershipKind } from "../books/ownership";
import type { BookMatch, Candidate } from "../books/queries";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import { GenreSelect } from "../genres/genre-select";
import { locationsQuery } from "../locations/queries";
import type { SeriesChoice } from "../series/queries";
import { SeriesField } from "../series/series-picker";
import type { Staged } from "../uploads/queries";
import { EditionChoice } from "./edition-choice";
import { PlaceChips } from "./place-chips";
import { canTakeBack, takeBack } from "./take-back";
import type { KeepAdding, Result } from "./use-keep-adding";
import { useToastUndo } from "./use-toast-undo";

// A card that was closed and opened again must not send its book twice.
const sending = new Map<string, Promise<Result>>();

type Spot = Pick<MouseEvent, "clientX" | "clientY">;
let secondPress: AbortController | undefined;

/**
 * The card goes with the press on its button, and the second press of a double
 * click would land on what lies there then, such as beside the window.
 */
function skipSecondPress(first: Spot) {
  const over = new AbortController();
  secondPress = over;
  const skip = (event: MouseEvent) => {
    const apart = Math.hypot(
      event.clientX - first.clientX,
      event.clientY - first.clientY,
    );
    if (apart > 10) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const options = { capture: true, signal: over.signal };
  window.addEventListener("pointerdown", skip, options);
  window.addEventListener("mousedown", skip, options);
  window.addEventListener("click", skip, options);
  setTimeout(() => over.abort(), 400);
}

/** Where a card starts: a found book, or what is known of one typed by hand. */
export type CardStart = (
  | { candidate: Candidate }
  | { byHand: { title?: string; isbn?: string } }
) & {
  /** A file that goes with the book. */
  upload?: {
    staged: Staged;
    name: string;
    next?: { label: string; press: () => void };
    /** Gives it to a book the library has. */
    attach: (match: BookMatch) => void;
    /** "It is another book": on to choose one. */
    another: () => void;
    /** A new book has it. */
    sent: () => void;
  };
};

const formId = "add-by-hand";
const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`#${formId} [name="${name}"]`);

/** The one card that adds a book. */
export function AddCard({
  start,
  own,
  startsReading = false,
  onBack,
  onOpenBook,
  onTyped,
  keep,
  onKept,
}: {
  keep: KeepAdding;
  /** Sent with "Keep adding": the card has done its work. */
  onKept: () => void;
  start: CardStart;
  /** A wish starts on the wishlist. */
  own?: OwnershipKind;
  /** "I am reading it" is on to begin with. */
  startsReading?: boolean;
  onBack: () => void;
  onOpenBook: (bookId: string) => void;
  /** Words were typed that closing would lose. */
  onTyped: (typed: boolean) => void;
}) {
  const { t } = useTranslation([
    "add",
    "books",
    "common",
    "find",
    "loans",
    "reading",
  ]);
  const toast = useToast();
  const format = useFormat();
  const queryClient = useQueryClient();
  const errorMessage = useBookErrorMessage();
  const candidate = "candidate" in start ? start.candidate : null;
  const byHand = "byHand" in start ? start.byHand : null;
  const upload = start.upload;
  const file = upload?.staged;
  const [which] = useState(() =>
    whichBook(candidate?.title ?? "", candidate?.matches ?? []),
  );
  const [chosen, setChosen] = useState(which.chosen);
  const [unchosen, setUnchosen] = useState(false);
  const choice = useRef<HTMLDivElement>(null);
  const match = which.likely.find(({ book }) => book.id === chosen) ?? null;
  const [genreId, setGenreId] = useState(candidate?.genreId ?? "");
  // An audiobook's files bring their series with them, also one that is new.
  const fileSeries = file?.kind === "audiobook" ? candidate?.series : null;
  const [series, setSeries] = useState<SeriesChoice | null>(() => {
    if (fileSeries && !fileSeries.id) return { name: fileSeries.name };
    return candidate && fromCandidate(candidate).series;
  });
  const [position, setPosition] = useState(
    fileSeries || candidate?.series?.id
      ? (candidate?.series?.position ?? null)
      : null,
  );
  /** What stands in the fields of a book typed by hand, as JSON. */
  const [draft, setDraft] = useState("");
  const typed: BookFormValues | null = draft ? JSON.parse(draft) : null;
  const firstDraft = useRef("");
  const values = useRef<BookFormValues>(undefined);
  const [refused, setRefused] = useState(false);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<PickedCover>();
  const [preview, setPreview] = useState<string>();
  const [note, setNote] = useState("");
  const [reading, setReading] = useState(startsReading);
  const [added, setAdded] = useState<Result>();
  const result = useRef<Result>(undefined);
  /** Undo removed the book itself: there is nothing left to open. */
  const [gone, setGone] = useState(false);
  const message = useRef("");
  const isShown = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    isShown.current = true;
    // The next card's button lies where the last one's did.
    secondPress?.abort();
    return () => {
      isShown.current = false;
    };
  }, []);
  // The card and then what became of it: each is read from its heading. A book
  // typed by hand starts in its title.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on that change
  useEffect(() => {
    if (byHand && !added) field("title")?.focus();
    else heading.current?.focus();
  }, [added]);
  useEffect(() => {
    if (!picked) return setPreview(undefined);
    if ("url" in picked) return setPreview(picked.previewUrl);
    let url: string | null = null;
    let gone = false;
    void coverPreview(picked.file).then((made) => {
      url = made;
      if (gone && made) URL.revokeObjectURL(made);
      else setPreview(made ?? undefined);
    });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [picked]);
  const dirty =
    draft !== firstDraft.current || note !== "" || picked !== undefined;
  /** Gone on to the next book: a second click must not go back twice. */
  const left = useRef(false);
  useLayoutEffect(() => {
    if (byHand && !left.current) onTyped(!added && dirty);
  });

  const flow = useAddBook({
    own: file ? undefined : own,
    file,
    // The switch goes away with a book that is read already.
    start: reading && !keepsStatus(match?.reading ?? null),
    initial: file ? undefined : keep.carried,
  });
  const { ownership } = flow;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for the book
  useEffect(() => flow.prefillFormat(candidate), []);
  const person = useChosenName(ownership.person);
  const { data: places } = useQuery(locationsQuery);
  const place = places
    ?.find(({ id }) => id === ownership.locationId)
    ?.path.filter(Boolean)
    .at(-1);
  const title =
    match?.book.title ??
    candidate?.title ??
    typed?.title ??
    byHand?.title ??
    "";
  const keys = addWords({ kind: ownership.kind, person, place });
  const worded = { title, ...keys.values };
  const words = {
    idle:
      file && match
        ? t("books:duplicate.addToBook")
        : t(`add:${keys.idle}`, worded),
    done: t(`add:${keys.done}`, worded),
    added: t(`add:${keys.added}`, worded),
  };

  const toastUndo = useToastUndo();
  const remove = async ({ bookId, made }: Result) => {
    try {
      return await takeBack(bookId, made);
    } finally {
      await invalidate(queryClient, "bookAdded");
    }
  };
  const undo = async (done: Result) => {
    const outcome = await remove(done);
    if (outcome === "kept") {
      toast({ message: t("books:remove.stays", { title: done.title }) });
    }
    return outcome;
  };
  // The card is gone, so the message at the bottom says it.
  const tell = (done: Result) =>
    toast({
      message: done.message,
      actions: canTakeBack(done.made)
        ? [
            {
              label: t("common:action.undo"),
              onClick: () => toastUndo(() => undo(done)),
            },
          ]
        : undefined,
    });
  const refuse = (error: Error) =>
    toast({ message: errorMessage(error), tone: "error" });

  const request = (note: string): Parameters<typeof flow.send>[0] => {
    if (match) {
      return {
        kind: "match",
        match,
        isbn13: candidate?.isbn13 ?? null,
        note,
      };
    }
    if (candidate) {
      return {
        kind: "create",
        note,
        payload: {
          ...fromCandidate(candidate),
          // The server takes the file's own cover.
          ...(file?.coverUrl && { coverUrl: undefined }),
          seriesSuggestion: undefined,
          genreId: genreId || null,
          series,
          seriesPosition: series ? position : null,
        },
        cover: null,
      };
    }
    const book = values.current as BookFormValues;
    return {
      kind: "create",
      note,
      payload: {
        ...book,
        narrators: book.narrators.length > 0 ? book.narrators : undefined,
        coverUrl: picked && "url" in picked ? picked.url : undefined,
      },
      cover: picked && "file" in picked ? picked.file : null,
    };
  };

  const keyOf = () => {
    if (file) return file.id;
    const book = candidate ?? values.current;
    const isbn = candidate ? candidate.isbn13 : values.current?.isbns[0];
    return isbn ?? fold([book?.title, ...(book?.authors ?? [])].join("\n"));
  };
  const send = () => {
    message.current = words.added;
    const key = keyOf();
    const extra = ownership.kind === "library" ? note.trim() : "";
    const sent =
      sending.get(key) ??
      flow.send(request(extra)).then((done) => {
        upload?.sent();
        const problem =
          "coverError" in done && done.coverError
            ? t("books:add.coverFailed", {
                title: done.title,
                reason: done.coverError,
              })
            : undefined;
        return { ...done, problem, message: problem ?? message.current };
      });
    sending.set(key, sent);
    const free = () => sending.delete(key);
    sent.then(free, free);
    return sent;
  };

  const add = useAction({
    run: () => {
      const sent = send();
      sent.then(
        (done) => {
          result.current = done;
          if (!isShown.current) tell(done);
        },
        (error: Error) => {
          if (!isShown.current) refuse(error);
        },
      );
      return sent;
    },
    settled: () => {
      const done = result.current;
      if (!isShown.current || !done) return;
      if (byHand && keep.on && !file) return goOn(() => Promise.resolve(done));
      setAdded(done);
      onTyped(false);
    },
    errorMessage,
  });

  /** The book that has the ISBN which a new one was refused for. */
  const takenBy =
    add.error instanceof ApiError && add.error.code === "isbn_taken"
      ? String(add.error.details.bookId)
      : undefined;

  const pressedAt = useRef<Spot>(undefined);
  const goOn = (send: () => Promise<Result>) => {
    if (left.current) return;
    left.current = true;
    keep.add(
      {
        key: keyOf(),
        title,
        authors: candidate?.authors ?? values.current?.authors ?? [],
        coverId: match?.book.id ?? candidate?.isbn13 ?? title,
        imageUrl:
          match?.book.thumbnailUrl ??
          candidate?.coverPreviewUrl ??
          (picked && "url" in picked ? picked.previewUrl : null),
        where: words.done,
        send,
        tell,
        refuse,
        takeBack: remove,
        errorMessage,
      },
      {
        kind: ownership.kind,
        locationId: ownership.locationId,
        person: ownership.person,
      },
    );
    // Nothing typed is lost, so going back must not ask.
    flushSync(() => onTyped(false));
    onKept();
    if (pressedAt.current) skipSecondPress(pressedAt.current);
  };

  const press = () => {
    if (chosen === undefined) {
      setUnchosen(true);
      choice.current?.querySelector("input")?.focus();
      return;
    }
    if (upload && match) return upload.attach(match);
    if (!flow.ready()) return;
    // What was typed by hand stays until the server has taken it.
    if (keep.on && !byHand && !file) goOn(send);
    else add.press();
  };
  const unfold = (name: string) => {
    const input = field(name);
    const details = input?.closest("details");
    if (details) details.open = true;
    input?.focus();
    // Room for the reason under it, which the footer would hide.
    input?.scrollIntoView({ block: "center" });
  };
  const submit = (next: BookFormValues) => {
    const wrong = wrongIn(next);
    setRefused(true);
    if (wrong.title) return field("title")?.focus();
    if (wrong.pageCount) return unfold("pageCount");
    if (wrong.publishedYear) return unfold("publishedYear");
    values.current = next;
    press();
  };
  const isbnRefused =
    takenBy !== undefined ||
    (add.error instanceof ApiError && add.error.code === "invalid_isbn");
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per refusal
  useEffect(() => {
    if (byHand && isbnRefused) unfold("isbns");
  }, [add.error]);

  const takeItBack = useAction({
    run: async () => {
      if (!added) return;
      const outcome = await undo(added);
      setGone(added.made.newBook && outcome === "gone");
    },
    errorMessage,
  });

  const back = (
    <Button
      variant="ghost"
      size="small"
      className="self-start"
      onClick={onBack}
    >
      <ArrowLeft aria-hidden size={18} />
      {t("add:back")}
    </Button>
  );
  const standing =
    chosen === null ? null : whereItStands(match ? [match] : which.certain);

  if (added) {
    return (
      <div className="flex flex-col items-center gap-4 overflow-y-auto p-6 text-center">
        <h2
          ref={heading}
          tabIndex={-1}
          className="font-semibold font-serif text-2xl outline-none"
        >
          {added.message}
        </h2>
        <div className="flex flex-wrap justify-center gap-2">
          {!gone && (
            <Button variant="ghost" onClick={() => onOpenBook(added.bookId)}>
              {t("books:add.open")}
            </Button>
          )}
          <Button onClick={upload?.next?.press ?? onBack}>
            {!upload?.next && <Plus aria-hidden size={18} />}
            {upload?.next?.label ?? t("add:another")}
          </Button>
          {canTakeBack(added.made) && (
            <ActionButton
              variant="secondary"
              action={takeItBack}
              words={{
                idle: t("common:action.undo"),
                done: t("common:action.undone"),
              }}
            />
          )}
        </div>
        <ActionReason action={takeItBack} />
      </div>
    );
  }

  const canRead =
    ownership.kind !== "reading-list" &&
    !keepsStatus(match?.reading ?? null) &&
    !(file && match);
  const isNew = chosen === null;
  const wrong = refused && typed ? wrongIn(typed) : null;

  const card = (fields?: BookFormParts) => (
    <>
      {/* Above what scrolls, so that nothing passes under the window's X. */}
      <div className="flex shrink-0 px-4 pt-4">{back}</div>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
        {fields ? (
          <>
            <h2 className="sr-only">{t("find:byHandRow")}</h2>
            {fields.title}
            {fields.authors}
          </>
        ) : null}
        {candidate && (
          <div className="flex flex-col items-center gap-1 text-center">
            <BookCover
              id={match?.book.id ?? candidate.isbn13 ?? candidate.title}
              title={candidate.title}
              authors={candidate.authors}
              imageUrl={
                match?.book.thumbnailUrl ??
                file?.coverUrl ??
                candidate.coverPreviewUrl
              }
              size="small"
              className="aspect-[2/3] h-auto w-[120px]"
            />
            <h2
              ref={heading}
              tabIndex={-1}
              className="mt-2 font-semibold font-serif text-[22px] leading-7 outline-none"
            >
              {candidate.title}
            </h2>
            <p className="text-[15px]">{candidate.authors.join(", ")}</p>
            <p className="text-[13px] text-ink-muted">
              {[
                candidate.publisher,
                candidate.publishedYear,
                candidate.pageCount &&
                  t("add:edition.pages", { count: candidate.pageCount }),
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
            {standing && (
              <p className="font-semibold text-sm">
                {standing.text === "here"
                  ? standing.place
                    ? t("add:where.here", { place: standing.place })
                    : t("add:where.noPlace")
                  : standing.text === "file"
                    ? t(`add:where.${standing.format}`)
                    : t(`add:where.${standing.text}`, {
                        person: standing.person,
                      })}
              </p>
            )}
          </div>
        )}
        {candidate && which.unsure && (
          <div ref={choice}>
            <EditionChoice
              candidate={candidate}
              matches={which.likely}
              value={chosen}
              error={unchosen ? t("add:edition.choose") : null}
              onChoose={(bookId) => {
                setChosen(bookId);
                setUnchosen(false);
              }}
            />
          </div>
        )}
        {upload && (
          <div className="flex flex-col items-center gap-1 text-center text-sm">
            <p className="[overflow-wrap:anywhere]">
              {match
                ? t("add:file.goesWith", {
                    name: upload.name,
                    title: match.book.title,
                  })
                : t("books:upload.withFile", {
                    name: upload.name,
                    size: format.fileSize(upload.staged.size),
                  })}
            </p>
            {file?.kind === "ebook" && file.isProtected && (
              <p className="text-ink-muted">{t("books:upload.protected")}</p>
            )}
            <Button variant="ghost" size="small" onClick={upload.another}>
              {t("add:edition.other")}
            </Button>
          </div>
        )}
        {!file && (
          <Segmented
            kind="choice"
            name="add-whose"
            label={t("add:whose.is", { count: 1 })}
            className="grid grid-cols-3"
            itemClassName="flex min-h-11 items-center justify-center px-1 text-center text-sm"
            inputClassName="absolute inset-0 size-full cursor-pointer opacity-0"
            items={[
              {
                value: "library",
                label: t(
                  (match?.copies.length ?? 0) > 0
                    ? "add:whose.more"
                    : "add:whose.ours",
                  { count: 1 },
                ),
              },
              { value: "borrowed", label: t("books:add.borrowedShort") },
              { value: "reading-list", label: t("add:whose.wishlist") },
            ]}
            value={ownership.kind}
            onChange={(kind) => {
              flow.setOwnership({ ...ownership, kind });
              if (kind === "reading-list") setReading(false);
            }}
          />
        )}
        {!file && ownership.kind === "library" && (
          <PlaceChips
            value={ownership.locationId}
            onChoose={(locationId) =>
              flow.setOwnership({ ...ownership, locationId })
            }
          />
        )}
        {ownership.kind === "borrowed" && (
          <>
            <PersonPicker
              label={t("add:whose.who", { count: 1 })}
              value={ownership.person}
              onChange={(person) => flow.setOwnership({ ...ownership, person })}
            />
            <Field
              label={t("loans:lend.dueOn")}
              type="date"
              min={todayIso()}
              value={ownership.dueOn}
              onChange={(event) =>
                flow.setOwnership({ ...ownership, dueOn: event.target.value })
              }
            />
          </>
        )}
        {ownership.kind === "reading-list" && (
          <p className="text-ink-muted text-sm">{t("add:whose.wishHint")}</p>
        )}
        {!(file && match) && (
          <details
            className="group"
            // A suggested series is only taken by somebody who sees it.
            open={
              startsReading ||
              // One a file brings is filled in already.
              Boolean(
                !fileSeries &&
                  candidate &&
                  fromCandidate(candidate).seriesSuggestion,
              ) ||
              undefined
            }
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold text-sm [&::-webkit-details-marker]:hidden">
              {t("add:more.title")}
              <ChevronDown
                aria-hidden
                size={16}
                className="group-open:rotate-180"
              />
            </summary>
            <div className="flex flex-col gap-4 pt-1">
              {!file && ownership.kind === "library" && (
                <CopyFormatPills
                  value={ownership.format}
                  onChange={(format) =>
                    flow.setOwnership({ ...ownership, format })
                  }
                />
              )}
              {isNew && candidate && (
                <>
                  <GenreSelect value={genreId} onChange={setGenreId} />
                  <SeriesField
                    value={series}
                    position={position}
                    suggestion={fromCandidate(candidate).seriesSuggestion}
                    onChange={(next) => {
                      setSeries(next);
                      onTyped(true);
                    }}
                    onPositionChange={setPosition}
                  />
                </>
              )}
              {canRead && (
                <label
                  htmlFor="add-reading"
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm"
                >
                  {t("add:more.reading")}
                  <Switch
                    id="add-reading"
                    checked={reading}
                    onCheckedChange={setReading}
                  />
                </label>
              )}
              {!file && ownership.kind === "library" && (
                <Field
                  label={t("books:copies.note")}
                  value={note}
                  maxLength={500}
                  onChange={(event) => {
                    setNote(event.target.value);
                    onTyped(event.target.value !== "");
                  }}
                />
              )}
              {fields && (
                <>
                  {fields.subtitle}
                  {fields.rest}
                  <div className="flex items-center gap-4">
                    <CoverButton
                      badgeClassName="-right-1.5 -bottom-1.5 size-7"
                      onClick={() => setPicking(true)}
                    >
                      <BookCover
                        id={formId}
                        title={title}
                        authors={typed?.authors ?? []}
                        imageUrl={preview ?? null}
                        size="small"
                      />
                    </CoverButton>
                    <span className="text-sm">{t("books:form.cover")}</span>
                    {picked && (
                      <Button
                        variant="ghost"
                        size="small"
                        className="ml-auto"
                        onClick={(event) => {
                          // It goes, so the cover takes the focus.
                          event.currentTarget.parentElement
                            ?.querySelector("button")
                            ?.focus();
                          setPicked(undefined);
                        }}
                      >
                        {t("books:covers.remove")}
                      </Button>
                    )}
                  </div>
                  <CoverPicker
                    open={picking}
                    onOpenChange={setPicking}
                    isbns={typed?.isbns ?? []}
                    language={typed?.language ?? null}
                    title={typed?.title ?? ""}
                    authors={typed?.authors ?? []}
                    currentCover={null}
                    picked={picked}
                    onUse={(cover) => {
                      setPicked(cover);
                      setPicking(false);
                    }}
                  />
                </>
              )}
            </div>
          </details>
        )}
      </div>
      <div
        className="flex flex-col gap-2 border-border border-t p-4"
        onPointerDown={({ clientX, clientY }) => {
          pressedAt.current = { clientX, clientY };
        }}
      >
        <FormError>
          {flow.personMissing ? t("books:add.choosePerson") : null}
        </FormError>
        <div className="flex flex-wrap items-center gap-3">
          {!file && (
            <label
              htmlFor="add-keep"
              className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"
            >
              <Switch
                id="add-keep"
                checked={keep.on}
                onCheckedChange={keep.setOn}
              />
              {t("add:keep.switch")}
            </label>
          )}
          <ActionButton
            action={{
              ...add,
              // By hand the form checks its fields first; Enter goes there too.
              press: fields
                ? () =>
                    (
                      document.getElementById(formId) as HTMLFormElement
                    ).requestSubmit()
                : press,
            }}
            words={{ idle: words.idle, done: words.done }}
            className="flex-1"
          />
        </div>
        <ActionReason action={add} />
        {takenBy && (
          <Button variant="ghost" onClick={() => onOpenBook(takenBy)}>
            {t("books:edit.openOther")}
          </Button>
        )}
        {fields && <button type="submit" hidden />}
      </div>
    </>
  );

  const frame = "flex min-h-0 flex-col";
  if (!byHand) return <div className={frame}>{card()}</div>;
  return (
    <BookForm
      id={formId}
      className={frame}
      initialValues={{
        title: byHand.title,
        isbns: byHand.isbn ? [byHand.isbn] : [],
      }}
      wrong={{
        title: wrong?.title ? t("add:byHand.noTitle") : undefined,
        pageCount: wrong?.pageCount ? t("books:form.pagesInvalid") : undefined,
        publishedYear: wrong?.publishedYear
          ? t("books:form.yearInvalid")
          : undefined,
      }}
      onEdit={(next) => {
        const json = JSON.stringify(next);
        firstDraft.current ||= json;
        setDraft(json);
      }}
      onSubmit={submit}
      arrange={card}
    />
  );
}

const wrongIn = ({ title, pageCount, publishedYear }: BookFormValues) =>
  wrongFields({
    title,
    pageCount: String(pageCount ?? ""),
    publishedYear: String(publishedYear ?? ""),
  });
