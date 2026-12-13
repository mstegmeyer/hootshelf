import { type Ref, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, type TextInputInstance, View } from "react-native";
import { colors } from "../../theme.ts";
import { Field } from "../connect/form-controls.tsx";
import { GenreRow } from "../genres/genre-row.tsx";
import { TimeFields } from "../reading/time-fields.tsx";
import type { BookPayload } from "./add-book-flow.ts";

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
    sortAs: initialValues.sortAs ?? "",
    pageCount: initialValues.pageCount?.toString() ?? "",
    duration: initialValues.duration ?? null,
    publishedYear: initialValues.publishedYear?.toString() ?? "",
    language: initialValues.language ?? "",
    genreId: initialValues.genreId ?? null,
    isbns: initialValues.isbns?.join(", ") ?? "",
    description: initialValues.description ?? "",
  }));
  const payload = (): BookPayload => ({
    title: values.title.trim(),
    subtitle: text(values.subtitle),
    authors: list(values.authors, /,/),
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
    complete: values.title.trim() !== "",
    payload,
  };
}

export function BookFormFields({
  form,
  withSortAs = false,
  descriptionRef,
}: {
  form: ReturnType<typeof useBookForm>;
  withSortAs?: boolean;
  descriptionRef?: Ref<TextInputInstance>;
}) {
  const { t } = useTranslation("books");
  const { values, change } = form;
  return (
    <View style={styles.form}>
      <Field
        label={t("form.title")}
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
      <View style={styles.row}>
        <View style={styles.cell}>
          <Field
            label={t("form.pages")}
            value={values.pageCount}
            onChangeText={(pageCount) => change({ pageCount })}
            keyboardType="number-pad"
            maxLength={6}
          />
        </View>
        <View style={styles.cell}>
          <Field
            label={t("form.year")}
            value={values.publishedYear}
            onChangeText={(publishedYear) => change({ publishedYear })}
            keyboardType="number-pad"
            maxLength={4}
          />
        </View>
        <View style={styles.cell}>
          <Field
            label={t("form.language")}
            value={values.language}
            onChangeText={(language) => change({ language })}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={50}
          />
        </View>
      </View>
      <View style={styles.length}>
        <TimeFields
          label={t("form.length")}
          value={values.duration}
          onChange={(duration) => change({ duration })}
        />
        <Text style={styles.hint}>{t("form.lengthHint")}</Text>
      </View>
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
        style={styles.description}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  row: { flexDirection: "row", gap: 12 },
  cell: { flex: 1 },
  length: { gap: 6 },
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
    color: colors.ink,
    textAlignVertical: "top",
  },
});
