import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState, PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { coverColor } from "../books/book-cover";
import { AddLocationDialog } from "./add-location-dialog";
import { LocationSelect } from "./location-select";
import { formatPath, type LocationNode, locationsQuery } from "./queries";

export function LocationsPage() {
  const { t } = useTranslation("locations");
  useDocumentTitle(t("title"));
  const query = useQuery(locationsQuery);
  const locations = query.data;
  const [selectedId, setSelectedId] = useState<string>();
  const selected = locations?.find((node) => node.id === selectedId);

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <AddLocationDialog
            trigger={<Button>{t("add")}</Button>}
            onCreated={setSelectedId}
          />
        }
      />
      {query.isError && (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      )}
      {locations?.length === 0 && <EmptyState>{t("empty")}</EmptyState>}
      {locations && locations.length > 0 && (
        <div className="flex flex-wrap items-start gap-8">
          <ul
            aria-label={t("title")}
            className="min-w-0 flex-[999_1_480px] overflow-hidden rounded-xl border border-border bg-surface"
          >
            {locations.map((node) => (
              <TreeRow
                key={node.id}
                node={node}
                hasChildren={locations.some((n) => n.parentId === node.id)}
                selected={node.id === selectedId}
                onSelect={() => setSelectedId(node.id)}
              />
            ))}
          </ul>
          <section
            aria-label={selected?.name}
            className="flex min-w-0 flex-[1_1_340px] flex-col gap-4 rounded-xl border border-border bg-surface p-5"
          >
            {selected ? (
              <LocationPanel
                key={selected.id}
                node={selected}
                childCount={
                  locations.filter((n) => n.parentId === selected.id).length
                }
                onSelect={setSelectedId}
              />
            ) : (
              <p className="text-ink-muted text-sm">{t("noSelection")}</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function TreeRow({
  node,
  hasChildren,
  selected,
  onSelect,
}: {
  node: LocationNode;
  hasChildren: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const depth = node.path.length - 1;
  return (
    <li className="border-border border-t first:border-t-0">
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        style={{ paddingLeft: 16 + depth * 24 }}
        className={cn(
          "flex h-11 w-full cursor-pointer items-center gap-2 pr-4 text-left text-sm",
          selected ? "bg-accent-tint" : "bg-surface hover:bg-ground",
          (selected || depth === 0) && "font-semibold",
        )}
      >
        {hasChildren ? (
          <ChevronDown aria-hidden size={16} className="text-ink-muted" />
        ) : (
          <span aria-hidden className="w-4" />
        )}
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        <span className="text-[13px] text-ink-muted tabular-nums">
          {node.bookCount}
        </span>
      </button>
    </li>
  );
}

function LocationPanel({
  node,
  childCount,
  onSelect,
}: {
  node: LocationNode;
  childCount: number;
  onSelect: (id: string | undefined) => void;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const [parentId, setParentId] = useState(node.parentId ?? "");

  const refresh = () => invalidate(queryClient, "locations");

  const save = useMutation({
    mutationFn: (json: { name: string; parentId: string | null }) =>
      unwrap(api.locations[":id"].$patch({ param: { id: node.id }, json })),
    onSuccess: refresh,
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate({
      name: String(new FormData(event.currentTarget).get("name")),
      parentId: parentId || null,
    });
  };

  const error = save.error;

  return (
    <>
      <div className="flex flex-col gap-1">
        {node.path.length > 1 && (
          <span className="text-[13px] text-ink-muted leading-[18px]">
            {formatPath(node.path.slice(0, -1))}
          </span>
        )}
        <h2 className="font-semibold font-serif text-[22px] leading-7">
          {node.name}
        </h2>
      </div>
      {node.bookCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Spines id={node.id} count={node.bookCount} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              to="/library"
              search={{ location: node.id }}
              className="font-semibold text-sm no-underline"
            >
              {t("showBooks", { count: node.bookCount })}
            </Link>
            <MoveBooksDialog
              node={node}
              hasChildren={childCount > 0}
              onMoved={refresh}
            />
          </div>
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label={t("name")}
          name="name"
          defaultValue={node.name}
          autoComplete="off"
          maxLength={100}
          required
        />
        <LocationSelect
          label={t("inside")}
          noneLabel={t("topLevel")}
          exclude={node.id}
          value={parentId}
          onChange={(event) => setParentId(event.target.value)}
        />
        <FormError>
          {error &&
            (error instanceof ApiError && error.code === "location_cycle"
              ? t("cycle")
              : errorMessage(error))}
        </FormError>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {t("save")}
          </Button>
          <AddLocationDialog
            parent={node}
            trigger={<Button variant="secondary">{t("addInside")}</Button>}
            onCreated={onSelect}
          />
        </div>
      </form>
      <div className="flex flex-col gap-0.5 border-border border-t pt-3">
        <DeleteLocationDialog
          node={node}
          childCount={childCount}
          onDeleted={async () => {
            onSelect(undefined);
            await refresh();
          }}
        />
      </div>
    </>
  );
}

/**
 * Asks whether to delete the location. When it holds books or other
 * locations, they move to the location picked here, by default its parent.
 */
function DeleteLocationDialog({
  node,
  childCount,
  onDeleted,
}: {
  node: LocationNode;
  childCount: number;
  onDeleted: () => Promise<void>;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(node.parentId ?? "");
  const targetRef = useRef<HTMLSelectElement>(null);
  const errorMessage = useErrorMessage();
  const toast = useToast();
  const holds = node.bookCount > 0 || childCount > 0;
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.locations[":id"].$delete({
          param: { id: node.id },
          query: holds ? { moveContentsTo: target || "nowhere" } : {},
        }),
      ),
    onSuccess: async () => {
      setOpen(false);
      toast({ message: t("deleted", { name: node.name }) });
      await onDeleted();
    },
  });

  const books = t("bookCount", { count: node.bookCount });
  const locations = t("locationCount", { count: childCount });
  const contents =
    node.bookCount > 0 && childCount > 0
      ? t("contentsBoth", { books, locations })
      : node.bookCount > 0
        ? books
        : locations;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setTarget(node.parentId ?? "");
        remove.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="danger" className="self-start">
          {t("delete")}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t("deleteTitle", { name: node.name })}
        closeLabel={t("common:form.cancel")}
        initialFocus={holds ? targetRef : undefined}
      >
        {holds ? (
          <LocationSelect
            ref={targetRef}
            label={t("deleteMoveTo", { contents })}
            noneLabel={t("noLocation")}
            exclude={node.id}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        ) : (
          <p className="text-sm">{t("deleteText")}</p>
        )}
        <FormError>
          {remove.error &&
            (remove.error instanceof ApiError &&
            remove.error.code === "location_cycle"
              ? t("cycle")
              : errorMessage(remove.error))}
        </FormError>
        <DialogFooter>
          <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
            {t("deleteSubmit")}
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">{t("common:form.cancel")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Moves every book standing in the location to another one in one step. */
function MoveBooksDialog({
  node,
  hasChildren,
  onMoved,
}: {
  node: LocationNode;
  hasChildren: boolean;
  onMoved: () => Promise<unknown>;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(node.parentId ?? "");
  const targetRef = useRef<HTMLSelectElement>(null);
  const errorMessage = useErrorMessage();
  const toast = useToast();
  const move = useMutation({
    mutationFn: () =>
      unwrap(
        api.locations[":id"]["move-books"].$post({
          param: { id: node.id },
          json: { to: target || null },
        }),
      ),
    onSuccess: async ({ moved }) => {
      setOpen(false);
      toast({ message: t("booksMoved", { count: moved }) });
      await onMoved();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setTarget(node.parentId ?? "");
        move.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary">{t("moveBooks")}</Button>
      </DialogTrigger>
      <DialogContent
        title={t("moveBooksTitle", { name: node.name })}
        closeLabel={t("common:form.cancel")}
        initialFocus={targetRef}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            move.mutate();
          }}
        >
          <LocationSelect
            ref={targetRef}
            label={t("moveBooksTo")}
            noneLabel={t("noLocation")}
            exclude={node.id}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
          {hasChildren && (
            <p className="text-[13px] text-ink-muted leading-5">
              {t("moveBooksChildren")}
            </p>
          )}
          <FormError>
            {move.error &&
              (move.error instanceof ApiError &&
              move.error.code === "location_cycle"
                ? t("cycle")
                : errorMessage(move.error))}
          </FormError>
          <DialogFooter>
            <Button type="submit" disabled={move.isPending}>
              {t("moveBooksSubmit")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary">{t("common:form.cancel")}</Button>
            </DialogClose>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A few book spines as a picture of what stands here. */
function Spines({ id, count }: { id: string; count: number }) {
  return (
    <div aria-hidden className="flex items-end gap-[3px]">
      {Array.from({ length: Math.min(count, 7) }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the spines never reorder
          key={i}
          className="w-3.5 rounded-[2px]"
          style={{
            height: 40 + ((i * 5) % 9),
            width: 12 + ((i * 7) % 9),
            background: coverColor(`${id}${i}`),
          }}
        />
      ))}
    </div>
  );
}
