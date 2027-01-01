import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { useDocumentTitle } from "../../lib/document-title";
import { ReturnedList, useReturned } from "./returned-list";

export function ReturnedPage() {
  const { t } = useTranslation(["people", "loans"]);
  useDocumentTitle(t("returned.everything"));
  const returned = useReturned();
  return (
    <>
      <PageHeader title={t("returned.everything")} />
      {returned.query.isSuccess && returned.loans.length === 0 ? (
        <p className="text-ink-muted">{t("loans:empty.returned")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <ReturnedList {...returned} showPerson />
        </div>
      )}
    </>
  );
}
