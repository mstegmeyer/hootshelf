import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FolderInput, type LucideIcon, Search, Smartphone } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import { phoneAppSectionId } from "../account/phone-app";
import { useFind } from "../find/use-find";

const way =
  "grid cursor-pointer grid-cols-[26px_1fr] content-start items-center gap-x-3 gap-y-2 rounded-xl bg-raised p-4 text-left font-semibold text-ink leading-snug no-underline hover:bg-chip-hover hover:text-ink sm:grid-cols-1 sm:justify-items-start";

/** What is offered where no book is yet: three ways to the first one. */
export function WaysToBegin({
  heading: Heading = "h2",
}: {
  heading?: "h1" | "h2" | null;
}) {
  const { t } = useTranslation("library");
  const find = useFind();
  const isAdmin = useQuery(sessionQuery).data?.user.role === "admin";
  const waiting = useQuery({
    queryKey: [...queryKeys.uploads.all, "waiting"],
    queryFn: () => unwrap(api.uploads.waiting.$get()),
    enabled: isAdmin,
  }).data?.ebooks;
  const ebooks = (
    <Way
      icon={FolderInput}
      title={t("begin.ebooks")}
      note={
        !isAdmin
          ? t("begin.upload")
          : waiting
            ? t("begin.waiting", { count: waiting })
            : t("begin.folder")
      }
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-5 py-8">
      {Heading && (
        <Heading className="text-center font-serif text-[22px] leading-7">
          {t("begin.title")}
        </Heading>
      )}
      <div className="grid w-full gap-2.5 sm:grid-cols-3">
        <button type="button" onClick={() => find.open()} className={way}>
          <Way
            icon={Search}
            title={t("begin.search")}
            note={t("begin.searchNote")}
          />
        </button>
        <Link to="/settings/devices" hash={phoneAppSectionId} className={way}>
          <Way
            icon={Smartphone}
            title={t("begin.scan")}
            note={t("begin.scanNote")}
          />
        </Link>
        {/* The import folder is the admin's; everybody may upload. */}
        {isAdmin ? (
          <Link to="/settings/import-ebooks" className={way}>
            {ebooks}
          </Link>
        ) : (
          <button type="button" onClick={() => find.open()} className={way}>
            {ebooks}
          </button>
        )}
      </div>
    </div>
  );
}

function Way({
  icon: Icon,
  title,
  note,
}: {
  icon: LucideIcon;
  title: string;
  note: string;
}) {
  return (
    <>
      <Icon aria-hidden size={26} className="text-accent" />
      <span>{title}</span>
      <span className="col-start-2 font-normal text-ink-muted text-sm sm:col-start-1">
        {note}
      </span>
    </>
  );
}
