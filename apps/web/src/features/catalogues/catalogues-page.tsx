import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  GripVertical,
  RefreshCw,
} from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { Switch } from "../../components/ui/switch";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  type CatalogueEntry,
  type CatalogueId,
  type CatalogueSettings,
  type CatalogueTestResult,
  cataloguesQuery,
  runCatalogueTest,
  type TestTargetId,
} from "./queries";
import { moveItem } from "./reorder";

const googleKeyGuideUrl =
  "https://developers.google.com/books/docs/v1/using#APIKey";
const dnbLicenceUrl = "https://www.dnb.de/EN/catalogueimage";

function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id={id} className="font-semibold font-serif text-[22px] leading-7">
          {title}
        </h2>
        {intro && <p className="text-ink-muted text-sm">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function StatusBadge({ status }: { status: CatalogueEntry["status"] }) {
  const { t } = useTranslation("catalogues");
  return (
    <span
      className={cn(
        "rounded-full px-2 font-medium text-xs leading-[18px]",
        status === "on" && "bg-accent-tint text-accent-hover",
        status === "off" && "bg-chip text-ink-muted",
        status === "needs_key" && "bg-lent-tint text-lent",
      )}
    >
      {t(`status.${status}`)}
    </span>
  );
}

function TestResultLine({ result }: { result: CatalogueTestResult }) {
  const { t } = useTranslation("catalogues");
  const format = useFormat();
  let text: string;
  if (result.status === "ok" && result.durationMs !== null) {
    text = t("testResult.ok", { ms: format.number(result.durationMs) });
  } else if (result.status === "error" && result.httpStatus !== null) {
    text = t("testResult.errorHttp", { status: result.httpStatus });
  } else {
    text = t(`testResult.${result.status}`);
  }
  return (
    <p
      className={cn(
        "font-medium text-xs",
        result.status === "ok" && "text-accent",
        result.status === "disabled" && "text-ink-muted",
        result.status === "no_key" && "text-lent",
        (result.status === "rate_limited" ||
          result.status === "timeout" ||
          result.status === "error") &&
          "text-danger",
      )}
    >
      {text}
    </p>
  );
}

type PatchBody = Parameters<typeof api.catalogues.$patch>[0]["json"];

function useUpdateCatalogues() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PatchBody) =>
      unwrap(api.catalogues.$patch({ json: body })),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.catalogues.all, updated);
    },
  });
}

function GoogleBooksKeySection({
  settings,
  readOnly,
  testResult,
  testing,
  onKeySaved,
  onKeyRemoved,
}: {
  settings: CatalogueSettings;
  readOnly: boolean;
  testResult?: CatalogueTestResult;
  testing: boolean;
  onKeySaved: () => void;
  onKeyRemoved: () => void;
}) {
  const { t } = useTranslation(["catalogues", "common"]);
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const update = useUpdateCatalogues();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const { source, lastFour } = settings.googleBooksKey;
  const showForm = !readOnly && (source === "none" || editing);

  const saveKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    update.mutate(
      { googleBooksApiKey: trimmed },
      {
        onSuccess: () => {
          setDraft("");
          setEditing(false);
          toast({ message: t("keySaved") });
          onKeySaved();
        },
      },
    );
  };

  const removeKey = () => {
    update.mutate(
      { googleBooksApiKey: null },
      {
        onSuccess: () => {
          setDraft("");
          setEditing(false);
          toast({ message: t("keyRemoved") });
          onKeyRemoved();
        },
      },
    );
  };

  return (
    <Section title={t("keyTitle")} intro={t("keyIntro")}>
      <div className="flex flex-col gap-1">
        <p className="text-sm">
          {source === "env"
            ? lastFour
              ? t("keyFromEnv", { lastFour })
              : t("keyFromEnvShort")
            : source === "database"
              ? lastFour
                ? t("keyFromDb", { lastFour })
                : t("keyFromDbShort")
              : t("keyNone")}
        </p>
        {testing ? (
          <p className="text-ink-muted text-xs">{t("testing")}</p>
        ) : testResult ? (
          <TestResultLine result={testResult} />
        ) : null}
      </div>

      {source === "database" && !readOnly && !editing && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={update.isPending}
            onClick={() => {
              update.reset();
              setEditing(true);
            }}
          >
            {t("keyReplace")}
          </Button>
          <Button
            variant="danger"
            disabled={update.isPending}
            onClick={removeKey}
            className="px-2"
          >
            {t("keyRemove")}
          </Button>
        </div>
      )}

      {showForm && (
        <form onSubmit={saveKey} className="flex max-w-md flex-col gap-3">
          <Field
            label={t("keyLabel")}
            type="password"
            name="googleBooksApiKey"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("keyPlaceholder")}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              update.reset();
            }}
            required
          />
          <FormError>
            {update.error ? errorMessage(update.error) : undefined}
          </FormError>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={update.isPending || !draft.trim()}>
              {t("keySave")}
            </Button>
            {editing && (
              <Button
                variant="secondary"
                disabled={update.isPending}
                onClick={() => {
                  setEditing(false);
                  setDraft("");
                  update.reset();
                }}
              >
                {t("common:form.cancel")}
              </Button>
            )}
          </div>
        </form>
      )}

      {!showForm && update.error && (
        <FormError>{errorMessage(update.error)}</FormError>
      )}

      <div className="flex flex-col gap-1.5 text-[13px] text-ink-muted leading-[18px]">
        <p>{t("keyBackupNote")}</p>
        <p>
          <a
            href={googleKeyGuideUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline"
          >
            {t("googleKeyLink")}
            <ExternalLink aria-hidden size={13} />
          </a>
        </p>
      </div>
    </Section>
  );
}

function DnbCoversSection({
  settings,
  readOnly,
  testResult,
}: {
  settings: CatalogueSettings;
  readOnly: boolean;
  testResult?: CatalogueTestResult;
}) {
  const { t } = useTranslation("catalogues");
  const errorMessage = useErrorMessage();
  const update = useUpdateCatalogues();
  const { enabled, source } = settings.dnbCovers;
  const disabled = readOnly || source === "env";

  return (
    <Section title={t("dnbCoversTitle")}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-sm">
              {t("names.dnb_covers")}
            </span>
            <StatusBadge status={enabled ? "on" : "off"} />
          </div>
          {source === "env" && (
            <p className="text-[13px] text-ink-muted leading-[18px]">
              {t("dnbCoversFromEnv")}
            </p>
          )}
          {testResult && <TestResultLine result={testResult} />}
        </div>
        <Switch
          aria-label={t("dnbCoversToggle")}
          checked={enabled}
          disabled={disabled}
          onCheckedChange={(checked) => {
            // Ignored while saving: disabling would drop the keyboard focus.
            if (!update.isPending) update.mutate({ dnbCovers: checked });
          }}
        />
      </div>
      <FormError>
        {update.error ? errorMessage(update.error) : undefined}
      </FormError>
      <div className="flex flex-col gap-1.5 text-[13px] text-ink-muted leading-[18px]">
        <p>{t("dnbCoversLicence")}</p>
        <p>
          <a
            href={dnbLicenceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline"
          >
            {t("dnbCoversLicenceLink")}
            <ExternalLink aria-hidden size={13} />
          </a>
        </p>
      </div>
    </Section>
  );
}

export function CataloguesPage() {
  const { t } = useTranslation("catalogues");
  useDocumentTitle(t("title"));
  const { data: instance } = useSuspenseQuery(instanceQuery);
  const readOnly = Boolean(instance.demo);
  const query = useQuery(cataloguesQuery);
  const update = useUpdateCatalogues();
  const errorMessage = useErrorMessage();

  const [testedIsbn, setTestedIsbn] = useState<string | null>(null);
  const [resultsById, setResultsById] = useState<
    Partial<Record<TestTargetId, CatalogueTestResult>>
  >({});
  const testMutation = useMutation({
    mutationFn: (target?: TestTargetId) => runCatalogueTest(target),
    onSuccess: (report) => {
      setTestedIsbn(report.isbn);
      setResultsById((current) => {
        const next = { ...current };
        for (const entry of report.results) next[entry.id] = entry;
        return next;
      });
    },
  });

  const [draggingId, setDraggingId] = useState<CatalogueId | null>(null);
  const [dragOverId, setDragOverId] = useState<CatalogueId | null>(null);

  const settings = query.data;
  const testingGoogleBooks =
    testMutation.isPending &&
    (testMutation.variables === undefined ||
      testMutation.variables === "googlebooks");

  // The controls stay enabled while saving, so that the keyboard focus stays on
  // them; until then another change is ignored.
  const save = (body: PatchBody) => {
    if (!update.isPending) update.mutate(body);
  };

  const reorder = (fromIndex: number, toIndex: number) => {
    if (!settings || readOnly || fromIndex === toIndex) return;
    if (toIndex < 0 || toIndex >= settings.catalogues.length) return;
    const nextOrder = moveItem(
      settings.catalogues.map((c) => c.id),
      fromIndex,
      toIndex,
    );
    save({ order: nextOrder });
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button
            disabled={testMutation.isPending || query.isPending}
            onClick={() => testMutation.mutate(undefined)}
          >
            <RefreshCw
              aria-hidden
              size={16}
              className={cn(testMutation.isPending && "animate-spin")}
            />
            {testMutation.isPending ? t("testing") : t("test")}
          </Button>
        }
      />

      {readOnly && (
        <p
          role="status"
          className="mb-4 rounded-xl border border-border bg-sidebar px-4 py-3 text-ink-muted text-sm"
        >
          {t("demoNotice")}
        </p>
      )}

      {testMutation.error && (
        <div className="mb-4">
          <FormError>{errorMessage(testMutation.error)}</FormError>
        </div>
      )}

      {query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : settings ? (
        <div className="flex flex-col gap-5">
          <Section title={t("orderTitle")} intro={t("orderIntro")}>
            {testedIsbn && (
              <p className="text-ink-muted text-xs">
                {t("testedIsbn", { isbn: testedIsbn })}
              </p>
            )}
            <ul className="overflow-hidden rounded-xl border border-border bg-surface">
              {settings.catalogues.map((entry, index) => {
                const name = t(`names.${entry.id}`);
                const testResult = resultsById[entry.id];
                const isDragging = draggingId === entry.id;
                const isDragOver =
                  dragOverId === entry.id && draggingId !== entry.id;
                return (
                  <li
                    key={entry.id}
                    draggable={!readOnly}
                    onDragStart={(event) => {
                      if (readOnly) return;
                      setDraggingId(entry.id);
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", entry.id);
                    }}
                    onDragOver={(event) => {
                      if (readOnly || !draggingId) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      if (dragOverId !== entry.id) setDragOverId(entry.id);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (readOnly || !draggingId) return;
                      const fromIndex = settings.catalogues.findIndex(
                        (item) => item.id === draggingId,
                      );
                      setDraggingId(null);
                      setDragOverId(null);
                      if (fromIndex !== -1) reorder(fromIndex, index);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverId(null);
                    }}
                    className={cn(
                      "flex items-start gap-3 border-border border-t px-4 py-3.5 transition-colors first:border-t-0",
                      isDragging && "opacity-50",
                      isDragOver && "bg-accent-tint/40",
                    )}
                  >
                    {!readOnly && (
                      <span
                        aria-hidden
                        className="mt-0.5 cursor-grab text-ink-muted active:cursor-grabbing"
                      >
                        <GripVertical size={18} />
                      </span>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{name}</span>
                        <StatusBadge status={entry.status} />
                      </div>
                      <p className="text-[13px] text-ink-muted leading-[18px]">
                        {t(`descriptions.${entry.id}`)}
                      </p>
                      {entry.id === "googlebooks" &&
                        entry.status === "needs_key" && (
                          <p className="text-[13px] text-lent leading-[18px]">
                            {t("googleNeedsKeyNote")}{" "}
                            <a
                              href={googleKeyGuideUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 underline"
                            >
                              {t("googleKeyLink")}
                              <ExternalLink aria-hidden size={12} />
                            </a>
                          </p>
                        )}
                      {testResult && <TestResultLine result={testResult} />}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            aria-label={t("moveUp", { name })}
                            aria-disabled={index === 0}
                            onClick={() => reorder(index, index - 1)}
                            className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent aria-disabled:hover:text-ink-muted"
                          >
                            <ArrowUp aria-hidden size={16} />
                          </button>
                          <button
                            type="button"
                            aria-label={t("moveDown", { name })}
                            aria-disabled={
                              index === settings.catalogues.length - 1
                            }
                            onClick={() => reorder(index, index + 1)}
                            className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent aria-disabled:hover:text-ink-muted"
                          >
                            <ArrowDown aria-hidden size={16} />
                          </button>
                        </>
                      )}
                      <Switch
                        aria-label={t("toggleCatalogue", { name })}
                        checked={entry.enabled}
                        disabled={readOnly}
                        onCheckedChange={(checked) =>
                          save({ enabled: { [entry.id]: checked } })
                        }
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-start justify-between gap-4 border-border border-t pt-4">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold text-sm">
                  {t("nationalFirstLabel")}
                </span>
                <p className="text-[13px] text-ink-muted leading-[18px]">
                  {t("nationalFirstHint")}
                </p>
              </div>
              <Switch
                aria-label={t("nationalFirstLabel")}
                checked={settings.dnbFirstForGerman}
                disabled={readOnly}
                onCheckedChange={(checked) =>
                  save({ dnbFirstForGerman: checked })
                }
              />
            </div>

            <FormError>
              {update.error ? errorMessage(update.error) : undefined}
            </FormError>
          </Section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <GoogleBooksKeySection
              settings={settings}
              readOnly={readOnly}
              testResult={resultsById.googlebooks}
              testing={testingGoogleBooks}
              onKeySaved={() => testMutation.mutate("googlebooks")}
              onKeyRemoved={() =>
                setResultsById((current) => {
                  const { googlebooks: _, ...rest } = current;
                  return rest;
                })
              }
            />

            <DnbCoversSection
              settings={settings}
              readOnly={readOnly}
              testResult={resultsById.dnb_covers}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
