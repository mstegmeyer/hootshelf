import { checkPattern, type FilePatterns, patternKinds } from "@hootshelf/core";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { invalidate, queryKeys } from "../../lib/query-keys";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { LayoutList } from "./layout-list";
import { type Move, MoveDialog } from "./move-dialog";
import { MoveProgress } from "./move-progress";
import { Preview } from "./preview";
import {
  type FilePatternSettings,
  filePatternsQuery,
  previewMoves,
  savePatterns,
} from "./queries";

const samePatterns = (a: FilePatterns, b: FilePatterns) =>
  patternKinds.every((kind) => a[kind] === b[kind]);

function useSaveErrorText() {
  const { t } = useTranslation("file-patterns");
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    const code = error instanceof ApiError ? error.code : null;
    if (code === "files_moving") return t("errors.filesMoving");
    if (code === "invalid_pattern") return t("errors.invalidPattern");
    return errorMessage(error);
  };
}

function PatternsForm({
  settings,
  demo,
}: {
  settings: FilePatternSettings;
  demo: boolean;
}) {
  const { t } = useTranslation(["file-patterns", "common"]);
  const errorText = useSaveErrorText();
  const queryClient = useQueryClient();
  const actions = useRef<HTMLDivElement>(null);
  // Null while nothing is changed, so that the stored patterns show.
  const [draft, setDraft] = useState<FilePatterns | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const patterns = draft ?? settings.patterns;
  const { moving, notMoved } = settings;

  const check = useMutation({ mutationFn: previewMoves });
  const save = useMutation({
    mutationFn: savePatterns,
    onSuccess: async (saved) => {
      // A look at the state from before the save must not overwrite it.
      await queryClient.cancelQueries({ queryKey: filePatternsQuery.queryKey });
      queryClient.setQueryData(queryKeys.filePatterns.all, saved);
      setDraft(null);
      setMove(null);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "files_moving") {
        setMove(null);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.filePatterns.all,
        });
      }
    },
  });

  const isMoving = moving !== null;
  const wasMoving = useRef(isMoving);
  useEffect(() => {
    if (wasMoving.current && !isMoving) {
      void invalidate(queryClient, "filesMoved");
    }
    wasMoving.current = isMoving;
  }, [isMoving, queryClient]);

  const busy = check.isPending || save.isPending;
  const canSave =
    !demo &&
    draft !== null &&
    !samePatterns(draft, settings.patterns) &&
    patternKinds.every((kind) => !checkPattern(kind, draft[kind]));

  const change = (next: FilePatterns) => {
    setDraft(next);
    // Also drops a question about moves that is still on its way.
    check.reset();
    save.reset();
  };

  const onSave = () => {
    if (!canSave || busy) return;
    save.reset();
    check.mutate(patterns, {
      onSuccess: (moves) => {
        if (moves.ebooks + moves.audiobooks > 0) return setMove(moves);
        save.mutate(patterns, { onSuccess: () => actions.current?.focus() });
      },
    });
  };

  const error = check.error ?? (move ? null : save.error);

  return (
    <div className="flex flex-col gap-6 rounded-xl border border-border bg-surface p-5">
      <LayoutList
        value={patterns}
        onChange={change}
        readOnly={demo || isMoving || save.isPending}
      />
      <div
        ref={actions}
        tabIndex={-1}
        className="flex flex-wrap items-center gap-x-3 gap-y-6"
      >
        {moving ? (
          <MoveProgress {...moving} />
        ) : (
          // Not `disabled`, which would drop the keyboard focus.
          <Button
            onClick={onSave}
            aria-disabled={!canSave || busy}
            aria-busy={busy}
            className="aria-disabled:cursor-default aria-disabled:opacity-60"
          >
            {busy && (
              <RefreshCw aria-hidden size={16} className="animate-spin" />
            )}
            {t("common:form.save")}
          </Button>
        )}
        <Preview patterns={patterns} />
        <span role="status" className="font-medium text-accent text-sm">
          {save.isSuccess && !moving && !draft && !notMoved && t("saved")}
        </span>
      </div>
      {error && <FormError>{errorText(error)}</FormError>}
      {!moving && notMoved > 0 && (
        <p role="status" className="text-danger text-sm">
          {t("notMoved", { count: notMoved })}
        </p>
      )}
      <MoveDialog
        move={move}
        saving={save.isPending}
        error={save.error ? errorText(save.error) : undefined}
        onConfirm={() => save.mutate(patterns)}
        onClose={() => {
          setMove(null);
          save.reset();
        }}
        returnFocus={() => actions.current}
      />
    </div>
  );
}

export function FilePatternsPage() {
  const { t } = useTranslation(["file-patterns", "settings"]);
  const title = t("settings:pages.files.title");
  useDocumentTitle(title);
  const { data: instance } = useSuspenseQuery(instanceQuery);
  const demo = Boolean(instance.demo);
  const query = useQuery(filePatternsQuery);

  return (
    <>
      <PageHeader title={title} />
      {demo && (
        <p
          role="status"
          className="mb-4 rounded-xl border border-border bg-sidebar px-4 py-3 text-ink-muted text-sm"
        >
          {t("demoNotice")}
        </p>
      )}
      {/* The last known state stays while a look for a newer one fails. */}
      {query.data ? (
        <PatternsForm settings={query.data} demo={demo} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
    </>
  );
}
