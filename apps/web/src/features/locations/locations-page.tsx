import { actionTimes } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { type CSSProperties, type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState, PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { invalidate } from "../../lib/query-keys";
import { AddLocationDialog } from "./add-location-dialog";
import { useLocationErrorMessage } from "./location-error-message";
import { LocationSelect } from "./location-select";
import { type LocationNode, locationsQuery } from "./queries";

const menuButtonId = (locationId: string) => `location-menu-${locationId}`;

/** What a row needs to show a place that was just added. */
type Added = {
  onAdded: (id: string) => void;
  /** The new place's menu button, once, for the closing dialog's focus. */
  takeAddedFocus: () => HTMLElement | null;
};

export function LocationsPage() {
  const { t } = useTranslation("locations");
  useDocumentTitle(t("title"));
  const query = useQuery(locationsQuery);
  const locations = query.data;
  const [addedId, setAddedId] = useState<string>();
  const focusNext = useRef<string | undefined>(undefined);
  // The dialog that added a place gives its focus to the new row's menu,
  // which also scrolls the row into view wherever it lands in the tree.
  const added: Added = {
    onAdded: (id) => {
      focusNext.current = id;
      setAddedId(id);
    },
    takeAddedFocus: () => {
      const id = focusNext.current;
      focusNext.current = undefined;
      return id ? document.getElementById(menuButtonId(id)) : null;
    },
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <AddLocationDialog
            trigger={<Button>{t("add")}</Button>}
            onCreated={added.onAdded}
            closeFocus={added.takeAddedFocus}
          />
        }
      />
      {query.isError && (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      )}
      {locations?.length === 0 && <EmptyState>{t("empty")}</EmptyState>}
      {locations && locations.length > 0 && (
        <ul
          aria-label={t("title")}
          className="overflow-hidden rounded-xl border border-border bg-surface"
        >
          {locations.map((node) => (
            <TreeRow
              key={node.id}
              node={node}
              childCount={
                locations.filter((n) => n.parentId === node.id).length
              }
              justAdded={node.id === addedId}
              added={added}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** A new place stays marked for as long as a button says "Done". */
const addedFor = { "--added-for": `${actionTimes.done}ms` } as CSSProperties;

/** A place: the row opens its books, the menu at its end edits it. */
function TreeRow({
  node,
  childCount,
  justAdded,
  added,
}: {
  node: LocationNode;
  childCount: number;
  justAdded: boolean;
  added: Added;
}) {
  const { t } = useTranslation("locations");
  const depth = node.path.length - 1;
  const layout = {
    style: { paddingLeft: 16 + depth * 24 },
    className: cn(
      "flex h-11 min-w-0 flex-1 items-center gap-2 pr-2 text-ink text-sm",
      depth === 0 && "font-semibold",
    ),
  };
  const content = (
    <>
      {childCount > 0 ? (
        <ChevronDown aria-hidden size={16} className="text-ink-muted" />
      ) : (
        <span aria-hidden className="w-4" />
      )}
      <span className="min-w-0 flex-1 truncate">{node.name}</span>
      <span className="text-[13px] text-ink-muted tabular-nums">
        {node.bookCount}
      </span>
    </>
  );
  return (
    <li
      style={justAdded ? addedFor : undefined}
      className={cn(
        "flex items-center border-border border-t pr-1 first:border-t-0",
        justAdded && "animate-added",
      )}
    >
      {node.bookCount > 0 ? (
        <Link
          to="/library"
          search={{ location: node.id }}
          aria-label={`${node.name}, ${t("bookCount", { count: node.bookCount })}`}
          {...layout}
          className={cn(
            layout.className,
            "no-underline hover:bg-ground hover:text-ink",
          )}
        >
          {content}
        </Link>
      ) : (
        <div {...layout}>{content}</div>
      )}
      <LocationMenu node={node} childCount={childCount} added={added} />
    </li>
  );
}

function LocationMenu({
  node,
  childCount,
  added,
}: {
  node: LocationNode;
  childCount: number;
  added: Added;
}) {
  const { t } = useTranslation("locations");
  const queryClient = useQueryClient();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<"edit" | "add" | "move" | "delete">();
  const dialog = {
    node,
    onClose: () => setOpen(undefined),
    returnFocus: () => trigger.current,
  };
  const refresh = () => invalidate(queryClient, "locations");

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          id={menuButtonId(node.id)}
          aria-label={t("menu", { name: node.name })}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink md:size-10"
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen("edit")}>
            {t("edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen("add")}>
            {t("addInside")}
          </DropdownMenuItem>
          {node.bookCount > 0 && (
            <DropdownMenuItem onSelect={() => setOpen("move")}>
              {t("moveBooks")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="text-danger data-[highlighted]:text-danger"
            onSelect={() => setOpen("delete")}
          >
            {t("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {open === "edit" && <EditLocationDialog {...dialog} onSaved={refresh} />}
      {open === "add" && (
        <AddLocationDialog
          parent={node}
          open
          onOpenChange={dialog.onClose}
          onCreated={added.onAdded}
          returnFocus={dialog.returnFocus}
          closeFocus={added.takeAddedFocus}
        />
      )}
      {open === "move" && (
        <MoveBooksDialog
          {...dialog}
          hasChildren={childCount > 0}
          onMoved={refresh}
        />
      )}
      {open === "delete" && (
        <DeleteLocationDialog
          {...dialog}
          childCount={childCount}
          onDeleted={refresh}
        />
      )}
    </>
  );
}

type RowDialogProps = {
  node: LocationNode;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
};

/** Renames the location or puts it inside another one. */
function EditLocationDialog({
  node,
  onClose,
  returnFocus,
  onSaved,
}: RowDialogProps & { onSaved: () => Promise<unknown> }) {
  const { t } = useTranslation(["locations", "common"]);
  const errorMessage = useLocationErrorMessage();
  const nameRef = useRef<HTMLInputElement>(null);
  const [parentId, setParentId] = useState(node.parentId ?? "");
  const save = useMutation({
    mutationFn: (json: { name: string; parentId: string | null }) =>
      unwrap(api.locations[":id"].$patch({ param: { id: node.id }, json })),
    onSuccess: async () => {
      await onSaved();
      onClose();
    },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate({
      name: String(new FormData(event.currentTarget).get("name")),
      parentId: parentId || null,
    });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        title={t("editTitle", { name: node.name })}
        initialFocus={nameRef}
        returnFocus={returnFocus}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t("name")}
            name="name"
            defaultValue={node.name}
            autoComplete="off"
            maxLength={100}
            ref={nameRef}
            required
          />
          <LocationSelect
            label={t("inside")}
            noneLabel={t("topLevel")}
            exclude={node.id}
            value={parentId}
            onChange={setParentId}
          />
          <FormError>{save.error && errorMessage(save.error)}</FormError>
          <DialogFooter>
            <Button type="submit" pending={save.isPending}>
              {t("save")}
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

/**
 * Asks whether to delete the location. When it holds books or other
 * locations, they move to the location picked here, by default its parent.
 */
function DeleteLocationDialog({
  node,
  onClose,
  returnFocus,
  childCount,
  onDeleted,
}: RowDialogProps & {
  childCount: number;
  onDeleted: () => Promise<unknown>;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const [target, setTarget] = useState(node.parentId ?? "");
  const targetRef = useRef<HTMLButtonElement>(null);
  const errorMessage = useLocationErrorMessage();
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
      onClose();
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
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        title={t("deleteTitle", { name: node.name })}
        initialFocus={holds ? targetRef : undefined}
        returnFocus={returnFocus}
      >
        {holds ? (
          <LocationSelect
            ref={targetRef}
            label={t("deleteMoveTo", { contents })}
            noneLabel={t("noLocation")}
            exclude={node.id}
            value={target}
            onChange={setTarget}
          />
        ) : (
          <p className="text-sm">{t("deleteText")}</p>
        )}
        <FormError>{remove.error && errorMessage(remove.error)}</FormError>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            pending={remove.isPending}
            onClick={() => remove.mutate()}
          >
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
  onClose,
  returnFocus,
  hasChildren,
  onMoved,
}: RowDialogProps & {
  hasChildren: boolean;
  onMoved: () => Promise<unknown>;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const [target, setTarget] = useState(node.parentId ?? "");
  const targetRef = useRef<HTMLButtonElement>(null);
  const errorMessage = useLocationErrorMessage();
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
      onClose();
      toast({ message: t("booksMoved", { count: moved }) });
      await onMoved();
    },
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        title={t("moveBooksTitle", { name: node.name })}
        initialFocus={targetRef}
        returnFocus={returnFocus}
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
            onChange={setTarget}
          />
          {hasChildren && (
            <p className="text-[13px] text-ink-muted leading-5">
              {t("moveBooksChildren")}
            </p>
          )}
          <FormError>{move.error && errorMessage(move.error)}</FormError>
          <DialogFooter>
            <Button type="submit" pending={move.isPending}>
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
