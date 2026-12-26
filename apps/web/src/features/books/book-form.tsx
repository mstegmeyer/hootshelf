import { languageOptions, latestPublishedYear } from "@hootshelf/core";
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
import { SelectField } from "../../components/ui/select";
import { TextareaField } from "../../components/ui/textarea-field";
import { TimeField } from "../../components/ui/time-field";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { GenreSelect } from "../genres/genre-select";
import type { SeriesChoice } from "../series/queries";
import { SeriesField, type SeriesSuggestion } from "../series/series-picker";
import { BookCover } from "./book-cover";
import { coverPreview } from "./cover-file";

export type BookFormValues = {
  title: string;
  subtitle: string | null;
  authors: string[];
  /** Only when editing; empty means the server's guess. */
  sortAs?: string;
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

/** The language select's value that reveals the field for any code. */
const otherLanguage = "other";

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
  withSortAs = false,
  audiobookLength,
  onSubmit,
  children,
}: {
  id: string;
  initialValues?: Partial<BookFormValues>;
  /** The current cover, shown until another image is chosen. */
  coverUrl?: string | null;
  /** A saved book's cover is chosen on its page instead. */
  withCover?: boolean;
  seriesSuggestion?: SeriesSuggestion;
  withSortAs?: boolean;
  /** The length of the book's audiobook in milliseconds: shown, not edited. */
  audiobookLength?: number;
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
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation("books");
  const format = useFormat();
  const [cover, setCover] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [coverRefused, setCoverRefused] = useState(false);
  const latestChoice = useRef(0);
  const [duration, setDuration] = useState(initialValues.duration ?? null);
  const [askLength, setAskLength] = useState(initialValues.duration != null);
  const [language, setLanguage] = useState(initialValues.language ?? "");
  const [series, setSeries] = useState<SeriesChoice | null>(
    initialValues.series ?? null,
  );
  const [seriesPosition, setSeriesPosition] = useState<number | null>(
    initialValues.seriesPosition ?? null,
  );
  const languages = languageOptions(
    initialValues.language ? [initialValues.language] : [],
    format.language,
    i18n.resolvedLanguage,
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

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    onSubmit(
      {
        title: String(data.get("title")).trim(),
        subtitle: text(data.get("subtitle")),
        authors: list(data.get("authors"), /,/),
        sortAs: withSortAs ? String(data.get("sortAs")).trim() : undefined,
        description: text(data.get("description")),
        pageCount: number(data.get("pageCount")),
        duration:
          audiobookLength === undefined
            ? number(data.get("duration")) || null
            : undefined,
        publishedYear: number(data.get("publishedYear")),
        language: text(data.get("language")),
        genreId: text(data.get("genreId")),
        series,
        seriesPosition: series ? seriesPosition : null,
        isbns: list(data.get("isbns"), /[,;\n]/),
      },
      cover,
      submitter?.getAttribute("value") ?? undefined,
    );
  };

  return (
    <form id={id} onSubmit={submit} className="flex flex-col gap-4">
      <Field
        label={t("form.title")}
        name="title"
        defaultValue={initialValues.title}
        maxLength={500}
        required
      />
      <Field
        label={t("form.subtitle")}
        name="subtitle"
        defaultValue={initialValues.subtitle ?? ""}
        maxLength={500}
      />
      <Field
        label={t("form.authors")}
        hint={t("form.authorsHint")}
        name="authors"
        defaultValue={initialValues.authors?.join(", ")}
      />
      {withSortAs && (
        <Field
          label={t("form.sortAs")}
          hint={t("form.sortAsHint")}
          name="sortAs"
          defaultValue={initialValues.sortAs}
          maxLength={200}
        />
      )}
      <div className="grid grid-cols-3 gap-3">
        <Field
          label={t("form.pages")}
          name="pageCount"
          type="number"
          inputMode="numeric"
          min={1}
          max={100000}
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
          defaultValue={initialValues.publishedYear ?? ""}
          className="w-full min-w-0"
        />
        <SelectField
          label={t("form.language")}
          name={language === otherLanguage ? undefined : "language"}
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
          className="w-full min-w-0"
        >
          <option value="">{t("form.languageNone")}</option>
          {languages.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
          <option value={otherLanguage}>{t("form.languageOther")}</option>
        </SelectField>
      </div>
      {language === otherLanguage && (
        <Field
          label={t("form.languageCode")}
          hint={t("form.languageCodeHint")}
          name="language"
          maxLength={50}
          autoFocus
        />
      )}
      {audiobookLength !== undefined ? (
        <div className="flex flex-col gap-1.5">
          <span className="font-semibold text-[13px] leading-[18px]">
            {t("form.length")}
          </span>
          <p className="text-sm">{format.length(audiobookLength)}</p>
        </div>
      ) : askLength ? (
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
          className="h-10 cursor-pointer self-start font-semibold text-accent text-sm hover:text-accent-hover"
        >
          {t("form.addLength")}
        </button>
      )}
      <GenreSelect name="genreId" defaultValue={initialValues.genreId ?? ""} />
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
              accept="image/*"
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
      if (error.code === "validation_failed" && error.message.includes("isbns"))
        return t("form.isbnInvalid");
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
