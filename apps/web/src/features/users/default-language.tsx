import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { isLanguage, type Language } from "../../i18n";
import { api, unwrap } from "../../lib/api";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { LanguageSelect } from "../account/language-select";
import { Section } from "../account/section";
import { defaultLanguageQuery } from "./queries";

/** The language people start with when an admin adds them. */
export function DefaultLanguage() {
  const { t } = useTranslation("users");
  const { data } = useSuspenseQuery(defaultLanguageQuery);
  const { data: instance } = useSuspenseQuery(instanceQuery);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const save = useMutation({
    mutationFn: (language: Language | null) =>
      unwrap(api.users["default-language"].$put({ json: { language } })),
    onSuccess: (_, language) =>
      queryClient.setQueryData(defaultLanguageQuery.queryKey, { language }),
  });
  const saved = isLanguage(data.language) ? data.language : null;

  return (
    <Section
      title={t("defaultLanguage.title")}
      intro={t(
        instance.demo ? "defaultLanguage.demo" : "defaultLanguage.intro",
      )}
    >
      <LanguageSelect
        label={t("defaultLanguage.title")}
        value={save.isPending ? save.variables : saved}
        disabled={Boolean(instance.demo)}
        onChange={(language) => save.mutate(language)}
      />
      <FormError>{save.error ? errorMessage(save.error) : undefined}</FormError>
    </Section>
  );
}
