import {
  digitsOnly,
  isValidPageCount,
  isValidPublishedYear,
} from "@hootshelf/core";
import { type Ref, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleSheet,
  Text,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from "react-native";
import { narratorsFormat } from "../../data/pull.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { GenreRow } from "../genres/genre-row.tsx";
import { TimeFields } from "../reading/time-fields.tsx";
import { Field, TextButton } from "../shell/form-controls.tsx";
import { PickerRow } from "../shell/picker-row.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useSyncState } from "../sync/refresh.ts";
import type { BookPayload } from "./add-book-flow.ts";

const descriptionLine = 22;
// The description's padding and border, above and below the lines.
const descriptionChrome = 26;

const list = (value: string, separator: RegExp) =>
  value
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean);
const text = (value: string) => value.trim() || null;
const number = (value: string) => (value.trim() ? Number(value) : null);

/**
 * The book's details as the web's book form has them, without the cover
 * image. Pass `initialValues` and a new `key` to start over. `sortAs` is only
 * edited, never given when adding.
 */
export function useBookForm(
  initialValues: Partial<BookPayload> & { sortAs?: string },
) {
  const [values, setValues] = useState(() => ({
    title: initialValues.title ?? "",
    subtitle: initialValues.subtitle ?? "",
    authors: initialValues.authors?.join(", ") ?? "",
    narrators: initialValues.narrators?.join(", ") ?? "",
    sortAs: initialValues.sortAs ?? "",
    pageCount: initialValues.pageCount?.toString() ?? "",
    duration: initialValues.duration ?? null,
    publishedYear: initialValues.publishedYear?.toString() ?? "",
    language: initialValues.language ?? "",
    genreId: initialValues.genreId ?? null,
    isbns: initialValues.isbns?.join(", ") ?? "",
    description: initialValues.description ?? "",
  }));
  const [initialNarrators] = useState(values.narrators);
  const payload = (): BookPayload => ({
    title: values.title.trim(),
    subtitle: text(values.subtitle),
    authors: list(values.authors, /,/),
    // Only what was typed: a server without narrators gets none, and a copy
    // that has not loaded them yet does not empty them.
    ...(values.narrators !== initialNarrators && {
      narrators: list(values.narrators, /,/),
    }),
    description: text(values.description),
    pageCount: number(values.pageCount),
    duration: values.duration || null,
    publishedYear: number(values.publishedYear),
    language: text(values.language),
    genreId: values.genreId,
    isbns: list(values.isbns, /[,;\n]/),
  });
  return {
    values,
    change: (changes: Partial<typeof values>) =>
      setValues((current) => ({ ...current, ...changes })),
    complete:
      values.title.trim() !== "" &&
      isValidPageCount(values.pageCount) &&
      isValidPublishedYear(values.publishedYear),
    payload,
  };
}

export function BookFormFields({
  form,
  withSortAs = false,
  audiobookLength,
  descriptionRef,
}: {
  form: ReturnType<typeof useBookForm>;
  withSortAs?: boolean;
  /** The audiobook's length when the book has one; shown instead of the length fields. */
  audiobookLength?: number;
  descriptionRef?: Ref<TextInputInstance>;
}) {
  const { fontScale } = useWindowDimensions();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const { values, change } = form;
  const [initialDuration] = useState(values.duration);
  const [askLength, setAskLength] = useState(values.duration != null);
  const [initialLanguage] = useState(values.language);
  const [other, setOther] = useState(false);
  const pick = usePickSheet();
  const hasNarrators = useSyncState().format >= narratorsFormat;
  const chooseLanguage = () =>
    pick({
      kind: "language",
      title: t("form.language"),
      value: values.language,
      own: initialLanguage,
      onPick: (language) => {
        setOther(false);
        change({ language });
      },
      // Reveals the field for any BCP 47 code.
      onOther: () => {
        if (other) return;
        setOther(true);
        change({ language: "" });
      },
    });

  return (
    <View style={styles.form}>
      <Field
        label={t("form.title")}
        required
        value={values.title}
        onChangeText={(title) => change({ title })}
        maxLength={500}
      />
      <Field
        label={t("form.subtitle")}
        value={values.subtitle}
        onChangeText={(subtitle) => change({ subtitle })}
        maxLength={500}
      />
      <Field
        label={t("form.authors")}
        hint={t("form.authorsHint")}
        value={values.authors}
        onChangeText={(authors) => change({ authors })}
        autoCorrect={false}
      />
      {withSortAs && (
        <Field
          label={t("form.sortAs")}
          hint={t("form.sortAsHint")}
          value={values.sortAs}
          onChangeText={(sortAs) => change({ sortAs })}
          maxLength={200}
          autoCorrect={false}
        />
      )}
      {hasNarrators && (
        <Field
          label={t("form.narrators")}
          hint={t("form.narratorsHint")}
          value={values.narrators}
          onChangeText={(narrators) => change({ narrators })}
          autoCorrect={false}
        />
      )}
      <View style={styles.row}>
        <View style={styles.cell}>
          <Field
            label={t("form.pages")}
            value={values.pageCount}
            onChangeText={(pageCount) =>
              change({ pageCount: digitsOnly(pageCount) })
            }
            hint={
              isValidPageCount(values.pageCount)
                ? undefined
                : t("form.pagesInvalid")
            }
            keyboardType="number-pad"
            maxLength={6}
          />
        </View>
        <View style={styles.cell}>
          <Field
            label={t("form.year")}
            value={values.publishedYear}
            onChangeText={(publishedYear) =>
              change({ publishedYear: digitsOnly(publishedYear) })
            }
            hint={
              isValidPublishedYear(values.publishedYear)
                ? undefined
                : t("form.yearInvalid")
            }
            keyboardType="number-pad"
            maxLength={4}
          />
        </View>
      </View>
      <PickerRow
        label={t("form.language")}
        value={
          other
            ? t("form.languageOther")
            : values.language
              ? (format.language(values.language) ?? values.language)
              : t("form.languageNone")
        }
        onPress={chooseLanguage}
      />
      {other && (
        <Field
          label={t("form.languageCode")}
          hint={t("form.languageCodeHint")}
          value={values.language}
          onChangeText={(language) => change({ language })}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          maxLength={50}
        />
      )}
      {audiobookLength !== undefined ? (
        <View style={styles.length}>
          <Text style={styles.label}>{t("form.length")}</Text>
          <Text style={styles.lengthValue}>
            {format.length(audiobookLength)}
          </Text>
        </View>
      ) : askLength ? (
        <View style={styles.length}>
          <TimeFields
            label={t("form.length")}
            value={values.duration}
            onChange={(duration) => change({ duration })}
            autoFocus={initialDuration == null}
          />
          <Text style={styles.hint}>{t("form.lengthHint")}</Text>
        </View>
      ) : (
        <View style={styles.addLength}>
          <TextButton
            label={t("form.addLength")}
            onPress={() => setAskLength(true)}
          />
        </View>
      )}
      <GenreRow
        value={values.genreId}
        onChange={(genreId) => change({ genreId })}
      />
      <Field
        label={t("form.isbns")}
        hint={t("form.isbnsHint")}
        value={values.isbns}
        onChangeText={(isbns) => change({ isbns })}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
      />
      <Field
        ref={descriptionRef}
        label={t("form.description")}
        value={values.description}
        onChangeText={(description) => change({ description })}
        maxLength={10_000}
        multiline
        // Five lines, then the text scrolls and the sheet stops growing.
        style={[
          styles.description,
          { maxHeight: 5 * descriptionLine * fontScale + descriptionChrome },
        ]}
      />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    form: { gap: 16 },
    row: { flexDirection: "row", gap: 12 },
    cell: { flex: 1 },
    length: { gap: 6 },
    addLength: { alignItems: "flex-start" },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    lengthValue: { fontSize: 15, lineHeight: 20, color: colors.ink },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    description: {
      minHeight: 120,
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 12,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      backgroundColor: colors.surface,
      fontSize: 16,
      lineHeight: descriptionLine,
      color: colors.ink,
      textAlignVertical: "top",
    },
  }),
);
