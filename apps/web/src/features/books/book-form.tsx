import { latestPublishedYear } from "@hootshelf/core";
import {
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError } from "../../components/ui/field";
import { FileButton } from "../../components/ui/file-button";
import { TextareaField } from "../../components/ui/textarea-field";
import { TimeField } from "../../components/ui/time-field";
import { ApiError } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { GenreSelect } from "../genres/genre-select";
import type { SeriesChoice } from "../series/queries";
import { SeriesField, type SeriesSuggestion } from "../series/series-picker";
import { BookCover } from "./book-cover";
import { coverPreview, coverTypes } from "./cover-file";
import { LanguageSelect, otherLanguage } from "./language-select";

export type BookFormValues = {
  title: string;
  subtitle: string | null;
  authors: string[];
  narrators: string[];
  description: string | null;
  pageCount: number | null;
  /** The audiobook's length in milliseconds. */
  duration?: number | null;
  publishedYear: number | null;
  language: string | null;
  genreId: string | null;
  series: SeriesChoice | null;
  seriesPosition: number | null;
  isbns: string[];
};

const list = (value: FormDataEntryValue | null, separator: RegExp) =>
  String(value ?? "")
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean);
const text = (value: FormDataEntryValue | null) =>
  String(value ?? "").trim() || null;
const number = (value: FormDataEntryValue | null) =>
  value ? Number(value) : null;

export type BookFormParts = Record<
  "title" | "subtitle" | "authors" | "rest",
  ReactNode
>;

const inOrder = ({ title, subtitle, authors, rest }: BookFormParts) => (
  <>
    {title}
    {subtitle}
    {authors}
    {rest}
  </>
);

/**
 * The book's metadata, and the cover of a book entered by hand. It keeps no
 * state of its own beyond the inputs: pass `initialValues` (and a new `key` to
 * start over) to prefill it.
 */
export function BookForm({
  id,
  initialValues = {},
  coverUrl = null,
  withCover = false,
  seriesSuggestion,
  onSubmit,
  onEdit,
  wrong,
  arrange = inOrder,
  className = "flex flex-col gap-4",
  children,
}: {
  id: string;
  initialValues?: Partial<BookFormValues>;
  /** The current cover, shown until another image is chosen. */
  coverUrl?: string | null;
  /** A saved book's cover is chosen on its page instead. */
  withCover?: boolean;
  seriesSuggestion?: SeriesSuggestion;
  /**
   * `intent` is the `value` of the submit button that was pressed, so a form
   * can offer several ways to submit.
   */
  onSubmit: (
    values: BookFormValues,
    cover: File | null,
    intent: string | undefined,
  ) => void;
  /** Further fields, errors and the submit buttons. */
  children?: ReactNode;
  /** Hears what stands in the fields, on every change of them. */
  onEdit?: (values: BookFormValues) => void;
  /** What is wrong, by field; the browser's own checks are off then. */
  wrong?: Partial<Record<"title" | "pageCount" | "publishedYear", string>>;
  /** Places the fields for a window that has more than them. */
  arrange?: (parts: BookFormParts) => ReactNode;
  className?: string;
}) {
  const { t } = useTranslation("books");
  const [cover, setCover] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [coverRefused, setCoverRefused] = useState(false);
  const latestChoice = useRef(0);
  const [duration, setDuration] = useState(initialValues.duration ?? null);
  const [askLength, setAskLength] = useState(initialValues.duration != null);
  const [language, setLanguage] = useState(initialValues.language ?? "");
  const codeField = useRef<HTMLInputElement>(null);
  const [genreId, setGenreId] = useState(initialValues.genreId ?? "");
  const [series, setSeries] = useState<SeriesChoice | null>(
    initialValues.series ?? null,
  );
  const [seriesPosition, setSeriesPosition] = useState<number | null>(
    initialValues.seriesPosition ?? null,
  );
  // Each preview address is freed when the next replaces it, and on closing.
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const chooseCover = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0] ?? null;
    const choice = ++latestChoice.current;
    if (!file) {
      setCoverRefused(false);
      setCover(null);
      setPreview(null);
      return;
    }
    const shown = await coverPreview(file);
    if (choice !== latestChoice.current) {
      if (shown) URL.revokeObjectURL(shown);
      return;
    }
    setCoverRefused(!shown);
    if (shown) {
      setCover(file);
      setPreview(shown);
    }
    // The refused file stays out of the field, so the old cover stays chosen.
    else input.value = "";
  };

  const read = (form: HTMLFormElement): BookFormValues => {
    const data = new FormData(form);
    return {
      title: String(data.get("title")).trim(),
      subtitle: text(data.get("subtitle")),
      authors: list(data.get("authors"), /,/),
      narrators: list(data.get("narrators"), /,/),
      description: text(data.get("description")),
      pageCount: number(data.get("pageCount")),
      duration: number(data.get("duration")) || null,
      publishedYear: number(data.get("publishedYear")),
      language:
        language === otherLanguage
          ? text(data.get("language"))
          : language || null,
      genreId: genreId || null,
      series,
      seriesPosition: series ? seriesPosition : null,
      isbns: list(data.get("isbns"), /[,;\n]/),
    };
  };
  const form = useRef<HTMLFormElement>(null);
  // Pickers change no input, so every render is a change as well.
  useEffect(() => {
    if (form.current) onEdit?.(read(form.current));
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // A form in a picker of one of the fields bubbles up to here.
    if (event.target !== event.currentTarget) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    onSubmit(
      read(event.currentTarget),
      cover,
      submitter?.getAttribute("value") ?? undefined,
    );
  };

  const parts: BookFormParts = {
    title: (
      <Field
        label={t("form.title")}
        name="title"
        defaultValue={initialValues.title}
        maxLength={500}
        required
        error={wrong?.title}
      />
    ),
    subtitle: (
      <Field
        label={t("form.subtitle")}
        name="subtitle"
        defaultValue={initialValues.subtitle ?? ""}
        maxLength={500}
      />
    ),
    authors: (
      <Field
        label={t("form.authors")}
        hint={t("form.authorsHint")}
        name="authors"
        defaultValue={initialValues.authors?.join(", ")}
      />
    ),
    rest: (
      <>
        <Field
          label={t("form.narrators")}
          hint={t("form.narratorsHint")}
          name="narrators"
          defaultValue={initialValues.narrators?.join(", ")}
        />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-3">
          <Field
            label={t("form.pages")}
            name="pageCount"
            type="number"
            inputMode="numeric"
            min={1}
            max={100000}
            error={wrong?.pageCount}
            defaultValue={initialValues.pageCount ?? ""}
            className="w-full min-w-0"
          />
          <Field
            label={t("form.year")}
            name="publishedYear"
            type="number"
            inputMode="numeric"
            min={0}
            max={latestPublishedYear()}
            error={wrong?.publishedYear}
            defaultValue={initialValues.publishedYear ?? ""}
            className="w-full min-w-0"
          />
          <LanguageSelect
            value={language}
            own={initialValues.language}
            onChange={setLanguage}
            codeField={codeField}
            className="w-full min-w-0"
          />
        </div>
        {language === otherLanguage && (
          <Field
            label={t("form.languageCode")}
            hint={t("form.languageCodeHint")}
            ref={codeField}
            name="language"
            maxLength={50}
          />
        )}
        {askLength ? (
          <TimeField
            label={t("form.length")}
            hint={t("form.lengthHint")}
            name="duration"
            value={duration}
            onChange={setDuration}
            autoFocus={initialValues.duration == null}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAskLength(true)}
            className="h-10 touch:min-h-11 cursor-pointer self-start font-semibold text-accent text-sm hover:text-accent-hover"
          >
            {t("form.addLength")}
          </button>
        )}
        <GenreSelect value={genreId} onChange={setGenreId} />
        <SeriesField
          value={series}
          position={seriesPosition}
          suggestion={seriesSuggestion}
          onChange={setSeries}
          onPositionChange={setSeriesPosition}
        />
        <Field
          label={t("form.isbns")}
          hint={t("form.isbnsHint")}
          name="isbns"
          inputMode="numeric"
          defaultValue={initialValues.isbns?.join(", ")}
          className="tabular-nums"
        />
        <TextareaField
          label={t("form.description")}
          name="description"
          defaultValue={initialValues.description ?? ""}
          maxLength={10000}
        />
      </>
    ),
  };

  return (
    <form
      id={id}
      ref={form}
      onSubmit={submit}
      onInput={(event) => onEdit?.(read(event.currentTarget))}
      noValidate={wrong !== undefined}
      className={className}
    >
      {arrange(parts)}
      {withCover && (
        <div className="flex items-center gap-4">
          <BookCover
            id={id}
            title={initialValues.title ?? ""}
            authors={[]}
            imageUrl={preview ?? coverUrl}
            size="small"
          />
          <div className="flex min-w-0 flex-col gap-1.5">
            <FileButton
              label={t("form.cover")}
              accept={coverTypes}
              onChange={chooseCover}
              fileName={cover?.name}
              invalid={coverRefused}
            />
            {coverRefused && <FormError>{t("form.imageInvalid")}</FormError>}
          </div>
        </div>
      )}
      {children}
    </form>
  );
}

/** Messages for the errors creating or editing a book can run into. */
export function useBookErrorMessage() {
  const { t } = useTranslation(["books", "uploads"]);
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    if (error instanceof ApiError) {
      if (error.code === "invalid_isbn") return t("form.isbnInvalid");
      if (error.code === "invalid_image") return t("form.imageInvalid");
      if (error.code === "file_too_large") return t("uploads:ebook.tooLarge");
      if (error.code === "isbn_taken") return t("edit.isbnTaken");
      if (error.code === "beyond_last_page") {
        const { page } = error.details;
        if (typeof page === "number")
          return t("edit.beyondLastPage", { count: page });
      }
    }
    return errorMessage(error);
  };
}
