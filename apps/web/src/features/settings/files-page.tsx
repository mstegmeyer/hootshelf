import { localTimeZone } from "@hootshelf/core";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download, FolderInput, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { buttonVariants } from "../../components/ui/button";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import { Section } from "../account/section";
import { FilePatternsSection } from "../file-patterns/file-patterns-section";
import { SettingRow } from "./setting-row";
import { useSettingsTitle } from "./settings-title";

const imports = {
  ebooks: "/settings/import-ebooks",
  audiobooks: "/settings/import-audiobooks",
} as const;

const button = buttonVariants({ variant: "secondary" });

/** What waits in the import folders on the server, and the way to it. */
function Folders() {
  const { t } = useTranslation("settings");
  const format = useFormat();
  const { data, error, refetch } = useQuery({
    queryKey: [...queryKeys.uploads.all, "waiting"],
    queryFn: () => unwrap(api.uploads.waiting.$get()),
    staleTime: 0,
  });
  const kinds = (["ebooks", "audiobooks"] as const).filter(
    (kind) => (data?.[kind] ?? 0) > 0,
  );
  const total = (data?.ebooks ?? 0) + (data?.audiobooks ?? 0);

  return (
    <SettingRow
      anchor="import-folders"
      title={t("files.folders")}
      hint={
        !data
          ? undefined
          : total === 0
            ? t("files.nothingWaits")
            : t("files.waiting", {
                count: total,
                books: format.list(
                  kinds.map((kind) =>
                    t(`files.${kind}`, { count: data[kind] }),
                  ),
                ),
              })
      }
    >
      {() => (
        <>
          <div className="flex flex-wrap gap-2">
            <Link to={imports.ebooks} className={button}>
              <FolderInput aria-hidden size={16} />
              {t("files.lookThroughEbooks")}
            </Link>
            <Link to={imports.audiobooks} className={button}>
              <FolderInput aria-hidden size={16} />
              {t("files.lookThroughAudiobooks")}
            </Link>
          </div>
          {error && (
            <QueryError
              error={error}
              onRetry={() => void refetch()}
              className="w-full py-4"
            />
          )}
        </>
      )}
    </SettingRow>
  );
}

export function FilesPage() {
  const { t } = useTranslation(["settings", "books"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  useSettingsTitle(t("pages.files.title"));
  const query = { query: { timeZone: localTimeZone() } };
  const downloads = [
    ["library", api.export["library.csv"].$path(query)],
    ["reading", api.export["reading.csv"].$path(query)],
  ] as const;

  return (
    <>
      <Section
        title={t("files.bringIn")}
        intro={t("files.bringInIntro", { add: t("books:add.title") })}
      >
        <div>
          {isAdmin && <Folders />}
          <SettingRow
            anchor="reading-history"
            title={t("files.history")}
            hint={t("files.historyHint")}
          >
            {() => (
              <Link to="/settings/reading-import" className={button}>
                <Upload aria-hidden size={16} />
                {t("files.chooseFile")}
              </Link>
            )}
          </SettingRow>
        </div>
      </Section>
      {isAdmin && <FilePatternsSection />}
      <Section
        anchor="take-out"
        title={t("files.takeOut")}
        intro={t("files.takeOutIntro")}
      >
        <div>
          {downloads.map(([kind, href]) => (
            <SettingRow
              key={kind}
              title={t(`files.${kind}`)}
              hint={t(`files.${kind}Hint`)}
            >
              {() => (
                <a
                  href={href}
                  download
                  aria-label={`${t("files.download")}: ${t(`files.${kind}`)}`}
                  className={button}
                >
                  <Download aria-hidden size={16} />
                  {t("files.download")}
                </a>
              )}
            </SettingRow>
          ))}
        </div>
      </Section>
    </>
  );
}
