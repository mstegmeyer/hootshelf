import { isOverdue, spineSize } from "@hootshelf/core";
import { useNavigate } from "@tanstack/react-router";
import {
  Ellipsis,
  Inbox,
  type LucideIcon,
  MapPin,
  TabletSmartphone,
} from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { cn } from "../../lib/cn";
import { useToday } from "../../lib/use-today";
import { Spine } from "../books/spine";
import { BookLink, type BookSelection } from "./book-views";
import type { Shelf, ShelfSpine } from "./shelves";

/** What a shelf in sight draws at once, and again near the end of it. */
const batch = 60;
const gap = 2;
const boardPadding = 20;
const shelfHeight = 293;

const widthOf = (spines: ShelfSpine[]) =>
  spines.reduce(
    (sum, { book, kind }) =>
      sum + spineSize({ ...book, format: kind }).width + gap,
    0,
  );

export function useShelfName() {
  const { t } = useTranslation("library");
  return ({ kind, path }: Shelf) => {
    if (kind === "unplaced") return t("shelves.withoutPlace");
    if (kind === "files") return t("shelves.files");
    const names = kind === "loose" ? [...path, t("shelves.lyingAbout")] : path;
    return names.join(", ");
  };
}

const icons: Partial<Record<Shelf["kind"], LucideIcon>> = {
  unplaced: Inbox,
  files: TabletSmartphone,
};

/** What dragging and the menu of a spine need from the view. */
export type ShelfActions = {
  /** The copy that hangs on the pointer. */
  dragging: string | null;
  over: string | null;
  itemProps: (copyId: string) => ComponentProps<"a">;
  targetProps: (key: string) => object;
  onMoveTo: (spine: ShelfSpine, from: string | null) => void;
  onSelect: (bookId: string) => void;
  /** The copy that was just moved without dragging, which takes the focus. */
  focus?: { copyId: string; to: string | null };
  onFocused: () => void;
};

export function ShelfRow({
  shelf,
  selection,
  actions,
}: {
  shelf: Shelf;
  selection?: BookSelection;
  actions: ShelfActions;
}) {
  const { t } = useTranslation("library");
  const name = useShelfName()(shelf);
  const count = t("books", { count: shelf.count });
  const { spines } = shelf;
  const [drawn, setDrawn] = useState(batch);
  /** Where Tab stops. */
  const [at, setAt] = useState(0);
  const current = Math.min(at, Math.max(0, spines.length - 1));
  const board = useRef<HTMLUListElement>(null);
  const rest = useRef<HTMLLIElement>(null);
  const toFocus = useRef<number>(undefined);
  /** The key of the spine whose menu is open. */
  const [menu, setMenu] = useState<string>();
  const navigate = useNavigate();
  const placeId = shelf.place?.id ?? null;
  const dropKey = shelf.kind === "files" ? undefined : (placeId ?? "unplaced");

  const { focus, onFocused } = actions;
  useEffect(() => {
    if (!focus || focus.to !== placeId || shelf.kind === "files") return;
    const index = spines.findIndex(({ copyId }) => copyId === focus.copyId);
    if (index < 0) return;
    toFocus.current = index;
    setAt(index);
    setDrawn((drawn) => Math.max(drawn, index + 1));
    onFocused();
  }, [focus, onFocused, placeId, shelf.kind, spines]);

  useEffect(() => {
    const element = rest.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setDrawn(drawn + batch);
        }
      },
      { root: board.current, rootMargin: "0px 600px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [drawn]);

  useLayoutEffect(() => {
    if (toFocus.current === undefined) return;
    const target = board.current?.querySelector<HTMLElement>(
      `[data-at="${toFocus.current}"]`,
    );
    if (!target) return;
    toFocus.current = undefined;
    target.focus();
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  const walk = (event: KeyboardEvent) => {
    const to = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      Home: 0,
      End: spines.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (to < 0 || to >= spines.length) return;
    toFocus.current = to;
    setAt(to);
    if (to >= drawn) setDrawn(to + 1);
  };

  const Icon = icons[shelf.kind] ?? MapPin;
  const remaining = spines.slice(drawn);

  return (
    <section
      {...(dropKey && actions.targetProps(dropKey))}
      aria-label={name}
      className="flex min-w-[min(100%,330px)] max-w-full flex-[1_1_auto] flex-col justify-end"
      style={{
        // A shelf outside the window is an empty board of the right size.
        contentVisibility: "auto",
        containIntrinsicSize: `auto ${widthOf(spines) + boardPadding}px auto ${shelfHeight}px`,
      }}
    >
      <header className="mb-3.5 flex items-center gap-3">
        <Icon aria-hidden size={19} className="shrink-0" />
        <h2 className="min-w-0 font-semibold font-serif text-[21px] leading-7">
          {name}
        </h2>
        <span aria-hidden className="text-ink-muted tabular-nums">
          {shelf.count}
        </span>
      </header>
      <ul
        ref={board}
        aria-label={`${name}, ${count}`}
        onKeyDown={walk}
        className={cn(
          "flex min-h-[236px] items-end gap-0.5 overflow-x-auto overflow-y-hidden rounded-t-[14px] px-2.5 pt-[22px] transition-colors [scrollbar-width:none]",
          dropKey && actions.over === dropKey && "bg-accent-tint",
        )}
      >
        {spines.slice(0, drawn).map((spine, index) => (
          <li
            key={spine.key}
            aria-posinset={index + 1}
            aria-setsize={spines.length}
            className={cn(
              "relative shrink-0",
              spine.copyId !== null &&
                actions.dragging === spine.copyId &&
                "opacity-25",
            )}
            onContextMenu={(event) => {
              if (selection || spine.lent) return;
              event.preventDefault();
              setAt(index);
              setMenu(spine.key);
            }}
          >
            <SpineTarget
              spine={spine}
              selection={selection}
              at={index}
              tabIndex={index === current ? 0 : -1}
              onFocus={() => setAt(index)}
              drag={
                spine.copyId && !spine.lent
                  ? actions.itemProps(spine.copyId)
                  : undefined
              }
            />
            {index === current && !selection && !spine.lent && (
              <DropdownMenu
                open={menu === spine.key}
                onOpenChange={(open) => setMenu(open ? spine.key : undefined)}
              >
                <DropdownMenuTrigger asChild>
                  {/* Only there once it has the focus: a pointer is to drag
                      the spine under it. */}
                  <button
                    type="button"
                    aria-label={`${t("shelves.moveOrOpen")}: ${spine.book.title}`}
                    title={t("shelves.moveOrOpen")}
                    tabIndex={0}
                    className="pointer-events-none absolute bottom-1 left-1/2 flex size-7 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full bg-surface text-ink opacity-0 shadow-float focus-visible:pointer-events-auto focus-visible:opacity-100 data-[state=open]:opacity-100"
                  >
                    <Ellipsis aria-hidden size={16} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem
                    onSelect={() =>
                      void navigate({
                        to: "/books/$bookId",
                        params: { bookId: spine.book.id },
                      })
                    }
                  >
                    {t("shelves.open")}
                  </DropdownMenuItem>
                  {spine.copyId && (
                    <DropdownMenuItem
                      onSelect={() => actions.onMoveTo(spine, placeId)}
                    >
                      {t("shelves.moveTo")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onSelect={() => actions.onSelect(spine.book.id)}
                  >
                    {t("shelves.select")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        ))}
        {remaining.length > 0 && (
          <li
            ref={rest}
            aria-hidden
            className="h-px shrink-0"
            style={{ width: widthOf(remaining) }}
          />
        )}
      </ul>
      <div
        className={cn(
          "h-2.5 rounded-sm bg-linear-to-b shadow-[0_10px_14px_-8px_rgb(0_0_0/.35)] forced-colors:border",
          shelf.kind === "files"
            ? "from-[light-dark(#d5e4e2,#2b3c3a)] to-[light-dark(#b8cdca,#1f2d2b)]"
            : "from-plank to-plank-shade",
        )}
      />
    </section>
  );
}

function SpineTarget({
  spine: { book, kind, lent },
  selection,
  at,
  tabIndex,
  onFocus,
  drag,
}: {
  spine: ShelfSpine;
  selection?: BookSelection;
  at: number;
  tabIndex: number;
  onFocus: () => void;
  /** Absent where the spine cannot be dragged. */
  drag?: ComponentProps<"a">;
}) {
  const { t } = useTranslation("library");
  const today = useToday();
  const late = lent && isOverdue({ dueOn: lent.dueOn, endedOn: null }, today);
  const name = [
    book.title,
    kind && t(`format.${kind}`),
    lent && t("shelves.hasIt", { name: lent.name }),
    late && t("shelves.late"),
  ]
    .filter(Boolean)
    .join(", ");
  const { width, height } = spineSize({ ...book, format: kind });
  const look = lent ? (
    <span
      aria-hidden
      style={{ width, height }}
      className={cn(
        "flex items-center justify-center overflow-hidden rounded-sm border-2 border-current border-dashed py-2 font-semibold text-xs leading-none",
        late ? "text-danger" : "text-ink-muted",
      )}
    >
      <span className="truncate [writing-mode:vertical-rl]">
        {t("shelves.hasIt", { name: lent.name })}
      </span>
    </span>
  ) : (
    <Spine book={book} kind={kind} />
  );
  const common = { "data-at": at, tabIndex, onFocus, title: name };

  if (!selection) {
    return (
      <BookLink
        item={book}
        aria-label={name}
        draggable={false}
        {...common}
        {...drag}
        className="group/book flex select-none no-underline outline-none [-webkit-touch-callout:none]"
      >
        {look}
      </BookLink>
    );
  }
  const checked = selection.selected.has(book.id);
  return (
    <label
      className={cn(
        "group/book relative flex cursor-pointer has-focus-visible:outline-[2.5px] has-focus-visible:outline-accent has-focus-visible:outline-offset-3",
        checked &&
          "-translate-y-3 rounded-sm outline-[3px] outline-accent outline-offset-1",
      )}
    >
      {look}
      <input
        type="checkbox"
        aria-label={name}
        checked={checked}
        onChange={() => selection.onToggle(book.id)}
        {...common}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  );
}
