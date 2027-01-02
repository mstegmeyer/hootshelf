import { useTranslation } from "react-i18next";
import { BookFormFields, type useBookForm } from "../books/book-form.tsx";
import { Field } from "../shell/form-controls.tsx";

type Form = ReturnType<typeof useBookForm>;

/** What a book typed by hand is asked for first; the title alone is enough. */
export function ByHandHead({ form }: { form: Form }) {
  const { t } = useTranslation("books");
  return (
    <>
      <Field
        label={t("form.title")}
        required
        value={form.values.title}
        onChangeText={(title) => form.change({ title })}
        maxLength={500}
      />
      <Field
        label={t("form.authors")}
        hint={t("form.authorsHint")}
        value={form.values.authors}
        onChangeText={(authors) => form.change({ authors })}
        autoCorrect={false}
      />
    </>
  );
}

export const ByHandRest = ({ form }: { form: Form }) => (
  <BookFormFields form={form} withHead={false} />
);
