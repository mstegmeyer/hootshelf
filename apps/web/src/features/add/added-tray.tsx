import { ChevronUp } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import { Ring } from "../../components/ui/ring";
import { useToast } from "../../components/ui/toast";
import { useAction } from "../../components/ui/use-action";
import { cn } from "../../lib/cn";
import { useDesktop } from "../../lib/use-desktop";
import { BookCover } from "../books/book-cover";
import { canTakeBack } from "./take-back";
import type { Entry, KeepAdding } from "./use-keep-adding";

/** Safari focuses no clicked button, so a lost focus may lie on these. */
const isLost = (element: Element | null) =>
  element === null ||
  element === document.body ||
  element.id === "main" ||
  element.matches('[role="dialog"]');

/** "Added just now", at the bottom of the window. */
export function AddedTray({
  tray,
  field,
}: {
  tray: KeepAdding;
  field: React.RefObject<HTMLInputElement | null>;
}) {
  const { t } = useTranslation("add");
  const isDesktop = useDesktop();
  const [unfolded, setUnfolded] = useState(false);
  const count = tray.entries.length;
  const failed = tray.entries.some((entry) => entry.state === "failed");
  // A refusal unfolds it, and it stays so once that is over.
  if (failed && !unfolded) setUnfolded(true);
  const open = isDesktop || unfolded;

  return (
    <>
      <p role="status" className="sr-only">
        {tray.said}
      </p>
      {count > 0 && (
        <section
          aria-label={t("keep.tray")}
          className="flex max-h-[35dvh] shrink-0 flex-col overflow-y-auto border-border border-t px-4 pb-2"
        >
          {isDesktop ? (
            <h2 className="pt-3 font-semibold text-[13px]">{t("keep.tray")}</h2>
          ) : (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setUnfolded(!open)}
              className="flex min-h-11 shrink-0 cursor-pointer items-center justify-between gap-2 font-semibold text-sm"
            >
              {`${t("keep.tray")}: ${count}`}
              <ChevronUp
                aria-hidden
                size={16}
                className={cn("shrink-0", open && "rotate-180")}
              />
            </button>
          )}
          <ul hidden={!open}>
            {tray.entries.map((entry) => (
              <Row key={entry.id} entry={entry} tray={tray} field={field} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Row({
  entry,
  tray,
  field,
}: {
  entry: Entry;
  tray: KeepAdding;
  field: React.RefObject<HTMLInputElement | null>;
}) {
  const { t } = useTranslation(["add", "books", "common"]);
  const toast = useToast();
  const row = useRef<HTMLLIElement>(null);
  const retried = useRef(false);
  /** Lent or read since, so it stays. */
  const [stays, setStays] = useState(false);
  const done = useRef<"gone" | "kept">(undefined);
  const { title, result } = entry;

  // "Try again" went away under the person; its successor takes the focus.
  useLayoutEffect(() => {
    if (entry.state !== "added" || !retried.current) return;
    retried.current = false;
    if (isLost(document.activeElement)) {
      row.current?.querySelector("button")?.focus();
    }
  }, [entry.state]);

  const moveFocus = () => {
    const now = document.activeElement;
    if (!row.current?.contains(now) && !isLost(now)) return;
    let next = row.current?.nextElementSibling;
    while (next && !next.querySelector("button")) {
      next = next.nextElementSibling;
    }
    (next?.querySelector("button") ?? field.current)?.focus();
  };

  const undo = useAction({
    run: async () => {
      if (!result) return;
      done.current = await entry.takeBack(result);
      if (done.current === "kept" && !row.current) {
        toast({ message: t("books:remove.stays", { title }) });
      }
    },
    settled: () => {
      if (!row.current) return;
      moveFocus();
      if (done.current === "kept") setStays(true);
      // At once, so that another Undo ending now does not lead to this row.
      else flushSync(() => tray.remove(entry));
    },
    errorMessage: entry.errorMessage,
  });

  return (
    <li ref={row} className="flex flex-col gap-1 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <BookCover
          id={entry.coverId}
          title={title}
          authors={entry.authors}
          imageUrl={entry.imageUrl}
          size="spine"
          className="w-8 shrink-0"
        />
        <div className="min-w-32 flex-1">
          <p className="truncate font-semibold text-sm">{title}</p>
          <p className="text-[13px] text-ink-muted">
            {stays
              ? t("books:remove.stays", { title })
              : entry.state === "failed"
                ? entry.reason
                : entry.state === "sending"
                  ? t("add:keep.adding")
                  : (result?.problem ?? entry.where)}
          </p>
        </div>
        {entry.state === "failed" && (
          <Button
            variant="secondary"
            size="small"
            aria-label={t("common:action.about", {
              word: t("common:errors.retry"),
              about: title,
            })}
            onClick={() => {
              retried.current = true;
              tray.retry(entry);
            }}
          >
            {t("common:errors.retry")}
          </Button>
        )}
        {entry.state === "sending" && <Ring phase="working" />}
        {result && !stays && canTakeBack(result.made) && (
          <ActionButton
            variant="secondary"
            size="small"
            about={title}
            action={undo}
            words={{
              idle: t("common:action.undo"),
              done: t("common:action.undone"),
            }}
          />
        )}
      </div>
      <ActionReason action={undo} />
    </li>
  );
}
