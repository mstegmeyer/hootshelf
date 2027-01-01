import {
  fold,
  isCertainMatch,
  matchesToChoose,
  todayIso,
  whereItStands,
} from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { Switch } from "../../components/ui/switch";
import { useToast } from "../../components/ui/toast";
import { useAction } from "../../components/ui/use-action";
import { invalidate } from "../../lib/query-keys";
import {
  fromCandidate,
  keepsStatus,
  type Made,
  useAddBook,
} from "../books/add-book-flow";
import { BookCover } from "../books/book-cover";
import { useBookErrorMessage } from "../books/book-form";
import { CopyFormatPills } from "../books/copy-dialogs";
import type { OwnershipKind } from "../books/ownership";
import type { BookMatch, Candidate } from "../books/queries";
import { PersonPicker, useChosenName } from "../contacts/person-picker";
import { GenreSelect } from "../genres/genre-select";
import { locationsQuery } from "../locations/queries";
import type { SeriesChoice } from "../series/queries";
import { SeriesField } from "../series/series-picker";
import { PlaceChooser } from "./place-chooser";
import { canTakeBack, takeBack } from "./take-back";

/**
 * The library's book a found one is added to, null for a new one, and undefined
 * while only the person can tell which it is.
 */
export function certainMatch({
  title,
  matches,
}: Candidate): BookMatch | null | undefined {
  const likely = matchesToChoose(matches);
  if (likely.length === 0) return null;
  const [only] = likely;
  return likely.length === 1 && only && isCertainMatch(title, only)
    ? only
    : undefined;
}

// A card that was closed and opened again must not send its book twice.
const sending = new Map<string, Promise<Result>>();
type Result = { bookId: string; title: string; made: Made; message: string };

/** The one card that adds a found book. */
export function AddCard({
  candidate,
  own,
  onBack,
  onOpenBook,
  onTyped,
}: {
  candidate: Candidate;
  /** A wish starts on the wishlist. */
  own?: OwnershipKind;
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
  const queryClient = useQueryClient();
  const errorMessage = useBookErrorMessage();
  const [match] = useState(() => certainMatch(candidate) ?? null);
  const [genreId, setGenreId] = useState(candidate.genreId ?? "");
  const [series, setSeries] = useState<SeriesChoice | null>(
    () => fromCandidate(candidate).series,
  );
  const [position, setPosition] = useState(
    candidate.series?.id ? candidate.series.position : null,
  );
  const [note, setNote] = useState("");
  const [reading, setReading] = useState(false);
  const [added, setAdded] = useState<Result>();
  const result = useRef<Result>(undefined);
  const message = useRef("");
  const isShown = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);
  // The card and then what became of it: each is read from its heading.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on that change
  useEffect(() => {
    heading.current?.focus();
  }, [added]);

  const flow = useAddBook({
    own,
    start: reading,
    onAdded: () => {},
  });
  const { ownership } = flow;
  const person = useChosenName(ownership.person);
  const { data: places } = useQuery(locationsQuery);
  const place = places
    ?.find(({ id }) => id === ownership.locationId)
    ?.path.filter(Boolean)
    .at(-1);
  const title = match?.book.title ?? candidate.title;
  const words =
    ownership.kind === "borrowed"
      ? {
          idle: person
            ? t("add:button.borrowed", { person })
            : t("add:button.borrowedNobody"),
          done: t("add:done.borrowed"),
          added: t("add:added.borrowed", { title, person: person ?? "" }),
        }
      : ownership.kind === "reading-list"
        ? {
            idle: t("add:button.wish"),
            done: t("add:done.wish"),
            added: t("add:added.wish", { title }),
          }
        : place
          ? {
              idle: t("add:button.place", { place }),
              done: t("add:done.place", { place }),
              added: t("add:added.place", { title, place }),
            }
          : {
              idle: t("add:button.library"),
              done: t("add:done.library"),
              added: t("add:added.library", { title }),
            };

  const undo = async ({ bookId, title, made }: Result) => {
    const outcome = await takeBack(bookId, made);
    await invalidate(queryClient, "bookAdded");
    if (outcome === "kept") {
      toast({ message: t("books:remove.stays", { title }) });
    }
  };

  const add = useAction({
    run: () => {
      message.current = words.added;
      const key =
        candidate.isbn13 ??
        fold([candidate.title, ...candidate.authors].join("\n"));
      const underWay = sending.get(key);
      const extra = ownership.kind === "library" ? note.trim() : "";
      const sent =
        underWay ??
        flow
          .send(
            match
              ? {
                  kind: "match",
                  match,
                  isbn13: candidate.isbn13,
                  note: extra,
                }
              : {
                  kind: "create",
                  note: extra,
                  payload: {
                    ...fromCandidate(candidate),
                    seriesSuggestion: undefined,
                    genreId: genreId || null,
                    series,
                    seriesPosition: series ? position : null,
                  },
                  cover: null,
                },
          )
          .then((done) => ({ ...done, message: message.current }));
      sending.set(key, sent);
      const free = () => sending.delete(key);
      sent.then(
        async (done) => {
          result.current = done;
          free();
          if (isShown.current) return;
          // The card is gone, so the message at the bottom says it.
          toast({
            message: done.message,
            actions: canTakeBack(done.made)
              ? [
                  {
                    label: t("common:action.undo"),
                    onClick: () => void undo(done),
                  },
                ]
              : undefined,
          });
        },
        (error: Error) => {
          free();
          if (!isShown.current) {
            toast({ message: errorMessage(error), tone: "error" });
          }
        },
      );
      return sent;
    },
    settled: () => {
      if (isShown.current) setAdded(result.current);
    },
    errorMessage,
  });

  const takeItBack = useAction({
    run: async () => {
      if (added) await undo(added);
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
  const standing = whereItStands(match ? [match] : []);

  if (added) {
    return (
      <div className="flex flex-col items-center gap-4 overflow-y-auto p-6 text-center">
        <h2
          ref={heading}
          tabIndex={-1}
          className="font-semibold font-serif text-2xl"
        >
          {added.message}
        </h2>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="ghost" onClick={() => onOpenBook(added.bookId)}>
            {t("books:add.open")}
          </Button>
          <Button onClick={onBack}>
            <Plus aria-hidden size={18} />
            {t("add:another")}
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
    ownership.kind !== "reading-list" && !keepsStatus(match?.reading ?? null);
  const isNew = match === null;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
        {back}
        <div className="flex flex-col items-center gap-1 text-center">
          <BookCover
            id={match?.book.id ?? candidate.isbn13 ?? candidate.title}
            title={candidate.title}
            authors={candidate.authors}
            imageUrl={match?.book.thumbnailUrl ?? candidate.coverPreviewUrl}
            size="small"
            className="w-[120px]"
          />
          <h2
            ref={heading}
            tabIndex={-1}
            className="mt-2 font-semibold font-serif text-[22px] leading-7"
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
        {ownership.kind === "library" && (
          <PlaceChooser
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
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold text-sm [&::-webkit-details-marker]:hidden">
            {t("add:more.title")}
            <ChevronDown
              aria-hidden
              size={16}
              className="group-open:rotate-180"
            />
          </summary>
          <div className="flex flex-col gap-4 pt-1">
            {ownership.kind === "library" && (
              <CopyFormatPills
                value={ownership.format}
                onChange={(format) =>
                  flow.setOwnership({ ...ownership, format })
                }
              />
            )}
            {isNew && (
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
              <div className="flex min-h-11 items-center justify-between gap-3 text-sm">
                <span id="add-reading">{t("add:more.reading")}</span>
                <Switch
                  aria-labelledby="add-reading"
                  checked={reading}
                  onCheckedChange={setReading}
                />
              </div>
            )}
            {ownership.kind === "library" && (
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
          </div>
        </details>
      </div>
      <div className="flex flex-col gap-2 border-border border-t p-4">
        <FormError>
          {flow.personMissing ? t("books:add.choosePerson") : null}
        </FormError>
        <ActionButton
          action={{
            ...add,
            press: () => {
              if (flow.ready()) add.press();
            },
          }}
          words={{ idle: words.idle, done: words.done }}
          className="w-full"
        />
        <ActionReason action={add} />
      </div>
    </div>
  );
}
