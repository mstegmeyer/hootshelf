import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { type Language, showLanguage } from "../../i18n";
import {
  chosenLanguage,
  forgetRememberedLanguage,
  keepDemoLanguage,
} from "../../i18n/language";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { LanguageSelect } from "./language-select";
import { Section } from "./section";

export function LanguageForm() {
  const { t } = useTranslation(["account", "common"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const { data: instance } = useSuspenseQuery(instanceQuery);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const account = session?.user.language ?? null;
  const isDemoAccount = instance.demo?.accounts.some(
    ({ email }) => email === session?.user.email,
  );

  const choose = useMutation({
    mutationFn: async (language: Language | null) => {
      if (isDemoAccount) {
        keepDemoLanguage(language);
        await showLanguage(account);
        return;
      }
      const saved = await unwrap(
        api.account.language.$put({ json: { language } }),
      );
      if (language === null) forgetRememberedLanguage();
      queryClient.setQueryData(queryKeys.session, saved);
      await showLanguage(saved.user.language);
    },
  });

  return (
    <Section
      title={t("languageTitle")}
      intro={isDemoAccount ? t("languageDemo") : t("languageIntro")}
    >
      <LanguageSelect
        label={t("languageTitle")}
        value={choose.isPending ? choose.variables : chosenLanguage(account)}
        onChange={(language) => choose.mutate(language)}
      />
      <FormError>
        {choose.error ? errorMessage(choose.error) : undefined}
      </FormError>
    </Section>
  );
}
