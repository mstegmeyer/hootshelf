import {
  clock,
  digitsOnly,
  dragged,
  finishesBook,
  reachedPercent,
  stepped,
} from "@hootshelf/core";
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { FormError } from "../../components/ui/field";
import { cn } from "../../lib/cn";
import { EditButton } from "./edit-button";
import type { Place } from "./place-saver";
import { useMoves } from "./use-moves";

const minute = 60_000;
/** Until here, in pixels, it may be a tap or the start of scrolling. */
const dragStart = 7;
/** Stands for the place in a text that is taken apart around it. */
const gap = "|";

export type PlacedBook = {
  id: string;
  title: string;
  pageCount: number | null;
  duration: number | null;
  /** It has no pages to stand on. */
  audiobookOnly: boolean;
};

/**
 * Where a reading stands, to change right there: the bar is dragged or moved
 * with the arrow keys, the page is typed. The pencil opens the dialog, and so
 * does a place that would not count beside the entries there are.
 *
 * So a place can come from the field, the bar, the dialog, a second try or
 * another device, and what the person did last on purpose wins. Moving the bar
 * drops what was typed before. A field that was only opened says nothing. A
 * place that failed is given up for one that is saved, not for a mere attempt.
 */
export function PageEdge({
  book,
  readingId,
  page,
  time,
  onOpenDialog,
  isWaiting = false,
}: {
  book: PlacedBook;
  readingId: string;
  page: number | null;
  time: number | null;
  /**
   * With what takes the focus when the dialog closes, and the place to start
   * from unless it is the one reached.
   */
  onOpenDialog: (opener: HTMLElement, start?: Place) => void;
  /** The status menu is open: what is chosen there goes before the last page. */
  isWaiting?: boolean;
}) {
  const { t } = useTranslation(["reading", "common"]);
  const reasonId = useId();
  const bar = useRef<HTMLDivElement>(null);
  const number = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const said = useRef<HTMLDivElement>(null);
  /** What the field shows, null while it is closed. */
  const [typed, setTyped] = useState<string | null>(null);
  /** Whether that is from the person, and not the place it was opened with. */
  const [isChanged, setIsChanged] = useState(false);
  const [isBeyond, setIsBeyond] = useState(false);

  const inTime = time !== null || (page === null && book.audiobookOnly);
  const total = inTime ? book.duration : book.pageCount;
  const reached = (inTime ? time : page) ?? 0;
  const placeText = (place: number | string) => {
    const text = inTime && typeof place === "number" ? clock(place) : place;
    if (inTime) {
      return total
        ? t("timeOf", { time: text, total: clock(total) })
        : String(text);
    }
    return total
      ? t("pageOf", { page: text, total })
      : t("page", { page: text });
  };

  /** The field was left during a press, and is submitted once that is over. */
  const isPostponed = useRef(false);
  const closeField = () => {
    const hadFocus =
      field.current !== null && document.activeElement === field.current;
    flushSync(() => {
      setTyped(null);
      setIsChanged(false);
      setIsBeyond(false);
    });
    isPostponed.current = false;
    if (hadFocus) number.current?.focus();
  };

  const isWithinBook = !total || Number(typed) <= total;
  const typedPage =
    typed && isChanged && !inTime && isWithinBook ? Number(typed) : null;

  const moves = useMoves({
    book,
    readingId,
    inTime,
    place: reached,
    placeText,
    typed: typedPage,
    onSaved: (place) => {
      if (typed !== null && Number(typed) === place) closeField();
    },
    onOutranked: (place, isLeaving) => {
      closeField();
      const opener = typed === null ? bar.current : number.current;
      if (opener && !isLeaving) onOpenDialog(opener, place);
    },
  });
  const { shown, standing, isSaid, action } = moves;

  // The button that says how it went is about to go, with the focus on it.
  useLayoutEffect(() => {
    if (!isSaid && said.current?.contains(document.activeElement)) {
      (bar.current ?? number.current)?.focus();
    }
  }, [isSaid]);

  const submit = ({ isConfirmed }: { isConfirmed: boolean }) => {
    if (typed === null) return;
    if (!isChanged && !isConfirmed) {
      closeField();
      return;
    }
    const to = Number(typed);
    if (typed !== "" && moves.isPending(to)) {
      // Leaving the field may be the way to the button that tries again.
      if (isConfirmed) moves.tryAgain();
      return;
    }
    if (typed === "" || to === standing) {
      moves.giveUp();
      closeField();
      return;
    }
    if (!isWithinBook) {
      setIsBeyond(true);
      return;
    }
    moves.moveTo(to);
    moves.settle();
  };

  const isPressed = useRef(false);
  const submitLeft = useRef(() => {});
  submitLeft.current = () => {
    if (!isPostponed.current || isWaiting) return;
    isPostponed.current = false;
    if (field.current === document.activeElement) return;
    submit({ isConfirmed: false });
  };
  useEffect(() => {
    // After what was chosen has begun, which sends the page itself.
    if (!isWaiting) setTimeout(() => submitLeft.current());
  }, [isWaiting]);
  const isTyping = typed !== null;
  // The last page finishes the book, which would disable "Abandoned" while it
  // is being pressed. So that page waits until the press is over.
  useEffect(() => {
    if (!isTyping) return;
    const onDown = () => {
      isPressed.current = true;
    };
    const onUp = () => {
      // The click comes right after it.
      setTimeout(() => {
        isPressed.current = false;
        submitLeft.current();
      });
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      isPressed.current = false;
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [isTyping]);

  const [before = "", after = ""] = placeText(gap).split(gap);
  const value = inTime ? clock(shown) : String(shown);
  const percent = reachedPercent(
    { page: inTime ? null : shown, time: inTime ? shown : null },
    book,
  );
  const digits = Math.max(total ? String(total).length : 4, value.length);
  const slot = { minWidth: `${digits}ch` };

  return (
    <div className="@container flex flex-col">
      <div className="flex h-11 items-center font-semibold text-[15px] tabular-nums leading-snug max-md:text-base md:h-9 pointer-coarse:text-base">
        <span className="shrink-0 whitespace-pre">
          {before}
          {inTime ? (
            value
          ) : (
            <span className="relative inline-block">
              <button
                ref={number}
                type="button"
                aria-label={t("common:action.about", {
                  word: t("progress.page"),
                  about: value,
                })}
                onClick={() => setTyped(value)}
                style={slot}
                className={cn(
                  "-mb-0.5 relative cursor-text border-accent border-b-2 border-dotted text-center before:absolute before:top-1/2 before:left-1/2 before:h-11 before:w-[max(100%,44px)] before:-translate-1/2 md:pointer-fine:before:h-7 md:pointer-fine:before:w-[max(100%,28px)]",
                  typed !== null && "invisible",
                )}
              >
                {value}
              </button>
              {typed !== null && (
                <input
                  ref={field}
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="done"
                  autoComplete="off"
                  aria-label={t("progress.page")}
                  aria-invalid={isBeyond || undefined}
                  aria-describedby={reasonId}
                  // biome-ignore lint/a11y/noAutofocus: it takes the place of the button pressed
                  autoFocus
                  value={typed}
                  onChange={(event) => {
                    setTyped(digitsOnly(event.target.value));
                    setIsChanged(true);
                    setIsBeyond(false);
                  }}
                  // Typing 90 replaces 60 instead of adding to it.
                  onFocus={(event) => event.currentTarget.select()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      // The number takes the focus and would open again.
                      event.preventDefault();
                      submit({ isConfirmed: true });
                    }
                    if (event.key === "Escape") {
                      moves.giveUp();
                      closeField();
                    }
                  }}
                  onBlur={() => {
                    const isLast = finishesBook(Number(typed), book.pageCount);
                    isPostponed.current =
                      isLast && (isPressed.current || isWaiting);
                    if (!isPostponed.current) submit({ isConfirmed: false });
                  }}
                  className={cn(
                    // Within the spaces of the text around it.
                    "absolute -inset-x-0.5 top-0 -bottom-0.5 rounded-sm border-accent border-b-2 bg-surface text-center text-ink outline-offset-0",
                    isBeyond && "border-danger text-danger animate-nudge",
                  )}
                />
              )}
            </span>
          )}
        </span>
        <div
          ref={said}
          className="grid min-w-0 flex-1 items-center *:col-start-1 *:row-start-1 @md:flex"
        >
          <span className={cn("whitespace-pre", isSaid && "@max-md:invisible")}>
            {after}
          </span>
          <ActionButton
            action={action}
            variant="ghost"
            words={{
              idle: moves.isUndoing
                ? t("common:action.undo")
                : t("common:form.save"),
              done: t("common:action.saved"),
            }}
            className={cn(
              "ml-1 h-11 justify-self-start px-2 md:pointer-fine:h-8",
              !isSaid && "invisible",
            )}
          />
          {percent !== null && (
            <span
              className={cn(
                "justify-self-end font-normal text-ink-muted text-sm leading-5 @max-[15rem]:hidden @md:ml-auto",
                isSaid && "@max-md:invisible",
              )}
            >
              {t("percent", { percent })}
            </span>
          )}
        </div>
        <EditButton
          label={t("book.updateProgress")}
          onClick={(event) => {
            // The last page is not handed on before the press is over.
            const place = typedPage ?? shown;
            onOpenDialog(
              event.currentTarget,
              place === reached ? undefined : moves.placeAt(place),
            );
          }}
        />
      </div>
      {total !== null && total > 0 && (
        <Bar
          ref={bar}
          label={t("common:action.about", {
            word: t(inTime ? "progress.unitTime" : "progress.unitPage"),
            about: book.title,
          })}
          total={total}
          grain={inTime ? minute : 1}
          text={placeText(shown)}
          bubble={inTime ? value : t("page", { page: value })}
          moves={{
            ...moves,
            moveTo: (to) => {
              if (typed !== null) closeField();
              moves.moveTo(to);
            },
          }}
        />
      )}
      <div id={reasonId}>
        {isBeyond ? (
          <FormError>
            {t("progress.beyondLastPage", { count: total ?? 0 })}
          </FormError>
        ) : (
          <ActionReason action={action} />
        )}
      </div>
    </div>
  );
}

/** Not a range input, which would jump to where it is tapped. */
function Bar({
  ref,
  label,
  total,
  grain,
  text,
  bubble,
  moves: { shown, isMoving, moved, moveTo, settle, settleSoon },
}: {
  ref: RefObject<HTMLDivElement | null>;
  label: string;
  total: number;
  grain: number;
  /** The place in words. */
  text: string;
  bubble: string;
  moves: ReturnType<typeof useMoves>;
}) {
  const hold = useRef<{
    pointerId: number;
    x: number;
    from: number;
    isDragging: boolean;
  }>(null);

  const letGo = (isCancelled: boolean) => {
    const held = hold.current;
    hold.current = null;
    if (!held?.isDragging) return;
    if (isCancelled) moveTo(held.from);
    settle();
  };
  const cancel = useRef(() => {});
  cancel.current = () => letGo(true);
  // A second finger anywhere means to zoom or to scroll.
  useEffect(() => {
    if (!isMoving) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== hold.current?.pointerId) cancel.current();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [isMoving]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    hold.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      from: moved() ?? shown,
      isDragging: false,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const held = hold.current;
    if (event.pointerId !== held?.pointerId) return;
    const way = event.clientX - held.x;
    if (!held.isDragging && Math.abs(way) < dragStart) return;
    const { width } = event.currentTarget.getBoundingClientRect();
    if (width === 0) return;
    held.isDragging = true;
    moveTo(dragged(held.from, way / width, { total, grain }));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const to = stepped(moved() ?? shown, event.key, { total, grain });
    if (to === null) return;
    event.preventDefault();
    moveTo(to);
    settleSoon();
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={shown}
      aria-valuetext={text}
      data-moving={isMoving || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => letGo(false)}
      onPointerCancel={() => letGo(true)}
      onLostPointerCapture={() => letGo(true)}
      onKeyDown={onKeyDown}
      onBlur={() => {
        if (!hold.current?.isDragging) settle();
      }}
      style={{ "--at": Math.min(1, shown / total) } as CSSProperties}
      className="group/bar relative h-11 cursor-ew-resize touch-pan-y select-none rounded-lg before:absolute before:-inset-x-[22px] before:inset-y-0 md:h-[34px] md:before:-inset-x-3"
    >
      <span className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-md bg-accent/20 forced-colors:border after:absolute after:inset-0 after:bg-[repeating-linear-gradient(90deg,rgb(0_0_0/.13)_0_1px,transparent_1px_4px)] transition-[height] duration-(--d-snap) ease-snap motion-safe:group-data-moving/bar:h-5">
        <span className="absolute inset-y-0 left-0 w-[calc(var(--at)*100%)] bg-accent forced-colors:bg-[Highlight] not-group-data-moving/bar:transition-[width] not-group-data-moving/bar:duration-(--d-settle) not-group-data-moving/bar:ease-settle" />
      </span>
      <span className="absolute top-1/2 left-[calc(var(--at)*100%)] h-[26px] w-1.5 -translate-1/2 rounded-[3px] bg-amber ring-3 ring-surface forced-colors:bg-[CanvasText] transition-[left,height] duration-(--d-settle) ease-settle motion-safe:group-data-moving/bar:h-[34px] group-data-moving/bar:transition-[height] group-data-moving/bar:duration-(--d-snap) group-data-moving/bar:ease-snap" />
      {isMoving && (
        <span
          aria-hidden
          // Its own share of the way to the left, so that it ends with the bar.
          className="pointer-events-none absolute bottom-full left-[calc(var(--at)*100%)] -translate-x-[calc(var(--at)*100%)] whitespace-nowrap rounded-[10px] bg-ink px-[11px] py-[5px] font-semibold text-on-ink text-sm tabular-nums leading-5 animate-pop forced-colors:border"
        >
          {bubble}
        </span>
      )}
    </div>
  );
}
