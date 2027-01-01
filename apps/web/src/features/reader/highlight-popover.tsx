import {
  type HighlightColour,
  highlightColours,
  highlightTints,
} from "@hootshelf/core";
import { Check, StickyNote, Trash2 } from "lucide-react";
import {
  type ReactNode,
  type Ref,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Switch } from "../../components/ui/switch";
import { cn } from "../../lib/cn";
import type { Box } from "./foliate-engine";
import { type ReaderTheme, readerPalettes } from "./settings";

const width = 312;
const gap = 8;
// Below the reader's top bar.
const topMost = 60;

const row =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-sm";

/**
 * Over a selection the colours and "Add note"; over a highlight also sharing and
 * removal. On a touch screen it lies at the bottom, clear of the browser's own
 * selection menu.
 */
export function HighlightPopover({
  ref,
  box,
  theme,
  docked,
  colour,
  noted,
  note,
  shared,
  onColour,
  onNote,
  onShare,
  onRemove,
  onClose,
}: {
  ref?: Ref<HTMLDivElement>;
  box: Box;
  theme: ReaderTheme;
  docked: boolean;
  /** The highlight's colour; left out for a selection. */
  colour?: HighlightColour;
  noted: boolean;
  /** The highlight's note on its card, in place of the button that asks for it. */
  note?: ReactNode;
  shared?: boolean;
  onColour: (colour: HighlightColour) => void;
  onNote?: () => void;
  onShare?: (shared: boolean) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("marks");
  const palette = readerPalettes[theme];
  const sharedText = useId();
  const own = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);

  /**
   * Keeps a press on the popover from ending the selection. A note being
   * written is left by it, which saves it first.
   */
  const keepSelection = (event: { preventDefault(): void }) => {
    if (!(document.activeElement instanceof HTMLTextAreaElement)) {
      event.preventDefault();
    }
  };

  useLayoutEffect(() => {
    const popover = own.current;
    if (docked || !popover) return;
    const place = () => {
      const height = popover.offsetHeight;
      const above = box.top - height - gap;
      setAt({
        top:
          above >= topMost
            ? above
            : Math.min(box.bottom + gap, window.innerHeight - height - gap),
        left: Math.max(
          gap,
          Math.min(box.left, window.innerWidth - width - gap),
        ),
      });
    };
    place();
    // Its note field opens and grows.
    const grown = new ResizeObserver(place);
    grown.observe(popover);
    return () => grown.disconnect();
  }, [box, docked]);

  return (
    <div
      ref={(element) => {
        own.current = element;
        if (typeof ref === "function") ref(element);
        else if (ref) ref.current = element;
      }}
      role="dialog"
      aria-label={t("highlight")}
      onPointerDown={keepSelection}
      onMouseDown={keepSelection}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className={cn(
        "fixed z-30 flex flex-col border p-2 shadow-lg",
        docked
          ? "inset-x-0 bottom-0 rounded-t-2xl pb-[max(8px,env(safe-area-inset-bottom))]"
          : "rounded-xl",
      )}
      style={{
        backgroundColor: palette.surface,
        borderColor: palette.border,
        color: palette.ink,
        colorScheme: palette.colorScheme,
        // Not hidden until placed: a note field could not take the cursor.
        ...(!docked && { width, ...(at ?? { opacity: 0 }) }),
      }}
    >
      <fieldset className="flex justify-between">
        <legend className="sr-only">{t("colour")}</legend>
        {highlightColours.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={colour === undefined ? undefined : colour === choice}
            onClick={() => onColour(choice)}
            className={cn(
              "flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg text-xs",
              colour === choice && "font-semibold",
            )}
          >
            <span
              aria-hidden
              className="flex size-7 items-center justify-center rounded-full border"
              style={{
                backgroundColor: highlightTints[theme][choice],
                borderColor: colour === choice ? palette.ink : palette.muted,
              }}
            >
              {colour === choice && <Check size={16} />}
            </span>
            {t(choice)}
          </button>
        ))}
      </fieldset>
      <div className="border-t pt-1" style={{ borderColor: palette.border }}>
        {note ?? (
          <button
            type="button"
            onClick={onNote}
            className={`${row} cursor-pointer`}
          >
            <StickyNote aria-hidden size={18} />
            {noted ? t("editNote") : t("addNote")}
          </button>
        )}
      </div>
      {onShare && (
        <div
          className={`${row} justify-between border-t py-1.5`}
          style={{ borderColor: palette.border, borderRadius: 0 }}
        >
          <span className="flex flex-col">
            <span aria-hidden>{t("share")}</span>
            <span
              id={sharedText}
              className="text-xs"
              style={{ color: palette.muted }}
            >
              {shared ? t("shareOthers") : t("sharePrivate")}
            </span>
          </span>
          <Switch
            checked={shared}
            onCheckedChange={onShare}
            aria-label={t("share")}
            aria-describedby={sharedText}
          />
        </div>
      )}
      {onRemove && (
        <div className="border-t pt-1" style={{ borderColor: palette.border }}>
          <button
            type="button"
            onClick={onRemove}
            className={`${row} cursor-pointer`}
            style={{
              color: palette.colorScheme === "dark" ? "#f08080" : "#9b2c2c",
            }}
          >
            <Trash2 aria-hidden size={18} />
            {t("removeHighlight")}
          </button>
        </div>
      )}
    </div>
  );
}
