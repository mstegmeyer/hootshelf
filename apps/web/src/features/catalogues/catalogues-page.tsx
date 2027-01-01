import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  GripVertical,
  Zap,
} from "lucide-react";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button, PlainButton } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { Switch } from "../../components/ui/switch";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { type Beside, besideAt, useDrag } from "../../lib/drag";
import { useFormat } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { PartHeader } from "../settings/part-header";
import { useSettingsTitle } from "../settings/settings-title";
import {
  type CatalogueId,
  type CatalogueSettings,
  type CatalogueTestResult,
  cataloguesQuery,
  runCatalogueTest,
  type TestTargetId,
} from "./queries";
import { movedBeside, moveItem } from "./reorder";

const googleKeyGuideUrl =
  "https://developers.google.com/books/docs/v1/using#APIKey";
const dnbLicenceUrl = "https://www.dnb.de/EN/catalogueimage";

function Section({
  anchor,
  title,
  intro,
  children,
}: {
  /** The section's `id`, for links to it. */
  anchor?: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      id={anchor}
      aria-labelledby={id}
      className="flex scroll-mt-6 flex-col gap-4 rounded-xl border border-border bg-surface p-5"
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

const arrowClass =
  "flex size-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink touch:size-11 aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent aria-disabled:hover:text-ink-muted";

const googleKeySectionId = "google-books-key";

/** Whether a catalogue is on is what its switch says; a missing key is not. */
function NeedsKeyBadge() {
  const { t } = useTranslation("catalogues");
  return (
    <Link
      to="/settings/catalogues"
      hash={googleKeySectionId}
      className="rounded-full bg-lent-tint px-2 font-medium text-lent text-xs leading-[18px] hover:text-lent"
    >
      {t("needsKey")}
    </Link>
  );
}

function useResultText() {
  const { t } = useTranslation("catalogues");
  const format = useFormat();
  return (result: CatalogueTestResult) => {
    if (result.status === "ok" && result.durationMs !== null) {
      return t("testResult.ok", { ms: format.number(result.durationMs) });
    }
    if (result.status === "error" && result.httpStatus !== null) {
      return t("testResult.errorHttp", { status: result.httpStatus });
    }
    return t(`testResult.${result.status}`);
  };
}

const resultTone = (result?: CatalogueTestResult) => {
  if (!result || result.status === "disabled") return "text-ink-muted";
  if (result.status === "ok") return "text-accent";
  return result.status === "no_key" ? "text-lent" : "text-danger";
};

function TestResultLine({ result }: { result: CatalogueTestResult }) {
  const resultText = useResultText();
  return (
    <p className={cn("font-medium text-xs", resultTone(result))}>
      {resultText(result)}
    </p>
  );
}

type PatchBody = Parameters<typeof api.catalogues.$patch>[0]["json"];

const updateKey = ["catalogues", "update"];
const testKey = ["catalogues", "test"];

const inOrder = (
  settings: CatalogueSettings,
  order: readonly CatalogueId[],
): CatalogueSettings => ({
  ...settings,
  catalogues: [...settings.catalogues].sort(
    (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
  ),
});

/**
 * Changes are sent one after the other; a new order shows at once. `error` is
 * why one was refused, until the next press here.
 */
function useUpdateCatalogues() {
  const queryClient = useQueryClient();
  const { queryKey } = cataloguesQuery;
  const [refusal, setRefusal] = useState<Error | null>(null);
  const mutation = useMutation({
    mutationKey: updateKey,
    scope: { id: "catalogues" },
    mutationFn: (body: PatchBody) =>
      unwrap(api.catalogues.$patch({ json: body })),
    onMutate: ({ order }) => {
      const before = queryClient.getQueryData(queryKey);
      if (order && before) {
        queryClient.setQueryData(queryKey, inOrder(before, order));
      }
      return { before: order && before };
    },
    onSuccess: (updated) => {
      // An answer would take back what still waits to be sent.
      if (queryClient.isMutating({ mutationKey: updateKey }) === 1) {
        queryClient.setQueryData(queryKeys.catalogues.all, updated);
      }
    },
    onError: async (error, _body, context) => {
      setRefusal(error);
      if (context?.before) {
        queryClient.setQueryData(queryKey, context.before);
      }
      // Answers that were passed over may have said what was saved.
      await queryClient.invalidateQueries({ queryKey });
    },
  });
  const mutate: typeof mutation.mutate = (body, options) => {
    setRefusal(null);
    mutation.mutate(body, options);
  };
  const reset = () => {
    setRefusal(null);
    mutation.reset();
  };
  return { ...mutation, error: refusal, mutate, reset };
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
    <Section
      anchor={googleKeySectionId}
      title={t("keyTitle")}
      intro={t("keyIntro")}
    >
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
            blocked={update.isPending}
            onClick={() => {
              update.reset();
              setEditing(true);
            }}
          >
            {t("keyReplace")}
          </Button>
          <Button
            variant="danger"
            pending={update.isPending}
            onClick={removeKey}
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
            <Button
              type="submit"
              disabled={!draft.trim()}
              pending={update.isPending}
            >
              {t("keySave")}
            </Button>
            {editing && (
              <Button
                variant="secondary"
                blocked={update.isPending}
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
    <Section anchor="dnb-covers" title={t("dnbCoversTitle")}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-semibold text-sm">{t("names.dnb_covers")}</span>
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
  const { t } = useTranslation(["catalogues", "settings", "common"]);
  useSettingsTitle(t("settings:pages.catalogues.title"));
  const { data: instance } = useSuspenseQuery(instanceQuery);
  const readOnly = Boolean(instance.demo);
  const query = useQuery(cataloguesQuery);
  const update = useUpdateCatalogues();
  const errorMessage = useErrorMessage();
  const resultText = useResultText();

  const [testedIsbn, setTestedIsbn] = useState<string | null>(null);
  const [resultsById, setResultsById] = useState<
    Partial<Record<TestTargetId, CatalogueTestResult>>
  >({});
  const keyVersion = useRef(0);
  const testMutation = useMutation({
    mutationKey: testKey,
    mutationFn: ({ target }: { target?: TestTargetId }) =>
      runCatalogueTest(target),
    onMutate: () => keyVersion.current,
    onSuccess: (report, { target }, version) => {
      setTestedIsbn(report.isbn);
      const isOfOldKey = (id: TestTargetId) =>
        id === "googlebooks" && version !== keyVersion.current;
      if (target) {
        setSaid(
          report.results
            .filter((entry) => !isOfOldKey(entry.id))
            .map((entry) =>
              t("common:action.about", {
                word: t(`names.${entry.id}`),
                about: resultText(entry),
              }),
            )
            .join(", "),
        );
      }
      setResultsById((current) => {
        const next = { ...current };
        for (const entry of report.results) {
          if (!isOfOldKey(entry.id)) next[entry.id] = entry;
        }
        return next;
      });
    },
  });
  const asking = useMutationState({
    filters: { mutationKey: testKey, status: "pending" },
    select: ({ state }) =>
      (state.variables as { target?: TestTargetId }).target ?? "all",
  });
  const isAsked = (target: TestTargetId) =>
    asking.includes("all") || asking.includes(target);
  const forgetGoogleBooks = () => {
    keyVersion.current++;
    setResultsById(({ googlebooks: _, ...rest }) => rest);
  };

  const settings = query.data;
  const list = useRef<HTMLUListElement>(null);
  /** What a screen reader is told. */
  const [said, setSaid] = useState("");
  const [gap, setGap] = useState<Beside | null>(null);
  const besidePointer = (id: string, y: number) =>
    besideAt(
      [...(list.current?.querySelectorAll<HTMLElement>("li") ?? [])].map(
        (row) => {
          const { top, bottom } = row.getBoundingClientRect();
          return { key: row.dataset.id ?? "", start: top, end: bottom };
        },
      ),
      y,
      id,
    );

  const reorder = (id: CatalogueId, order: CatalogueId[]) => {
    const position = order.indexOf(id);
    if (settings?.catalogues[position]?.id === id) return;
    setSaid(
      t("moved", {
        name: t(`names.${id}`),
        position: position + 1,
        total: order.length,
      }),
    );
    update.mutate({ order });
  };

  const drag = useDrag({
    onOver: (target, at) =>
      setGap(
        target && drag.dragging ? besidePointer(drag.dragging, at.y) : null,
      ),
    onDrop: (item, _target, at) => {
      const id = item as CatalogueId;
      const beside = besidePointer(id, at.y);
      if (!settings || !beside) return;
      const order = settings.catalogues.map((c) => c.id);
      reorder(id, movedBeside(order, id, beside));
    },
  });
  const move = (id: CatalogueId, from: number, to: number) => {
    const order = settings?.catalogues.map((c) => c.id) ?? [];
    reorder(id, moveItem(order, from, to));
  };

  return (
    <>
      <PartHeader title={t("title")} />

      {readOnly && (
        <p
          role="status"
          className="mb-4 rounded-xl border border-border bg-raised px-4 py-3 text-ink-muted text-sm"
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
          <Section
            anchor="catalogue-order"
            title={t("orderTitle")}
            intro={t("orderIntro")}
          >
            {testedIsbn && (
              <p className="text-ink-muted text-xs">
                {t("testedIsbn", { isbn: testedIsbn })}
              </p>
            )}
            <p aria-live="polite" className="sr-only">
              {said}
            </p>
            <ul
              ref={list}
              {...drag.targetProps("catalogues")}
              className="overflow-hidden rounded-xl border border-border bg-surface"
            >
              {settings.catalogues.map((entry, index) => {
                const name = t(`names.${entry.id}`);
                const result = resultsById[entry.id];
                const answer = result ? resultText(result) : t("notAsked");
                const answerId = `catalogue-answer-${entry.id}`;
                const draggable = !readOnly && drag.itemProps(entry.id);
                return (
                  <li
                    key={entry.id}
                    data-id={entry.id}
                    {...draggable}
                    onPointerDown={(event) => {
                      const onControl = (event.target as Element).closest(
                        "a, button",
                      );
                      if (draggable && !onControl) {
                        draggable.onPointerDown(event);
                      }
                    }}
                    className={cn(
                      "flex flex-wrap items-center gap-x-3 gap-y-1 border-border border-t bg-surface px-3 py-3 first:border-t-0",
                      !readOnly && "select-none",
                      drag.dragging === entry.id && "opacity-40",
                      gap &&
                        "before" in gap &&
                        gap.before === entry.id &&
                        "shadow-[inset_0_3px_var(--color-accent)]",
                      gap &&
                        "after" in gap &&
                        gap.after === entry.id &&
                        "shadow-[inset_0_-3px_var(--color-accent)]",
                    )}
                  >
                    {!readOnly && (
                      <span
                        data-grip
                        aria-hidden
                        className="-mx-2 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center text-ink-muted active:cursor-grabbing"
                      >
                        <GripVertical size={18} />
                      </span>
                    )}
                    <span className="w-4 shrink-0 font-semibold text-sm tabular-nums">
                      {index + 1}
                    </span>
                    <div className="flex min-w-0 flex-[1_1_11rem] flex-col gap-1">
                      <span className="font-semibold text-sm">{name}</span>
                      <p className="text-[13px] text-ink-muted leading-[18px]">
                        {t(`descriptions.${entry.id}`)}
                      </p>
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      {entry.status === "needs_key" ? (
                        <NeedsKeyBadge />
                      ) : (
                        <PlainButton
                          aria-label={t("testOne", { name })}
                          aria-describedby={answerId}
                          pending={isAsked(entry.id)}
                          onClick={() =>
                            testMutation.mutate({ target: entry.id })
                          }
                          className={cn(
                            "flex min-h-11 min-w-20 cursor-pointer items-center justify-end rounded-lg px-2 text-right font-medium text-xs tabular-nums hover:bg-chip",
                            resultTone(result),
                          )}
                        >
                          <span id={answerId}>{answer}</span>
                        </PlainButton>
                      )}
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            aria-label={t("moveUp", { name })}
                            aria-disabled={index === 0}
                            onClick={() => move(entry.id, index, index - 1)}
                            className={arrowClass}
                          >
                            <ArrowUp aria-hidden size={16} />
                          </button>
                          <button
                            type="button"
                            aria-label={t("moveDown", { name })}
                            aria-disabled={
                              index === settings.catalogues.length - 1
                            }
                            onClick={() => move(entry.id, index, index + 1)}
                            className={arrowClass}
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
                          update.mutate({ enabled: { [entry.id]: checked } })
                        }
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button
              variant="secondary"
              pending={asking.includes("all")}
              onClick={() => testMutation.mutate({})}
              className="self-start"
            >
              <Zap aria-hidden size={16} />
              {t("test")}
            </Button>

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
                  update.mutate({ dnbFirstForGerman: checked })
                }
              />
            </div>

            <FormError>
              {update.error ? errorMessage(update.error) : undefined}
            </FormError>
          </Section>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <GoogleBooksKeySection
              settings={settings}
              readOnly={readOnly}
              testResult={resultsById.googlebooks}
              testing={isAsked("googlebooks")}
              onKeySaved={() => {
                forgetGoogleBooks();
                testMutation.mutate({ target: "googlebooks" });
              }}
              onKeyRemoved={forgetGoogleBooks}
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
