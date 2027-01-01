import {
  coverTones,
  type ReadFormat,
  spineSize,
  toneOf,
} from "@hootshelf/core";
import { Star } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { coverColor } from "./book-cover";
import { FormatIcon } from "./format-icon";

/**
 * The shading that makes the back of a book round, darkest at its edges. Where
 * the title stands it leaves the tone alone, for which the ink was chosen.
 */
const rounded = (left: string, light: string, right: string) =>
  `linear-gradient(90deg, rgb(0 0 0 / ${left}), rgb(255 255 255 / ${light}) 18%, rgb(255 255 255 / 0) calc(50% - 0.6em), rgb(0 0 0 / 0) calc(50% + 0.6em), rgb(0 0 0 / ${right}))`;

const bound = rounded("0.26", "0.14", "0.18");
const cased = rounded("0.2", "0.12", "0.14");

/** The two bands across a printed book. */
const band =
  "before:absolute before:inset-x-0 before:top-2 before:h-0.5 before:bg-current before:opacity-35 after:absolute after:inset-x-0 after:bottom-2 after:h-0.5 after:bg-current after:opacity-35";

/**
 * The back of a book in the colour of its cover, as thick as the book. An
 * e-book is a device and an audiobook a case, each with its icon; `kind` null
 * looks like print. It lifts while the `group/book` around it is pointed at or
 * focused.
 *
 * Decorative: whatever it stands in names the book.
 */
export function Spine({
  book,
  kind,
  rating = null,
  dimmed = false,
  scale = 1,
  children,
}: {
  book: {
    id: string;
    title: string;
    thumbnailUrl: string | null;
    pageCount: number | null;
    /** In milliseconds. */
    duration: number | null;
  };
  kind: ReadFormat | null;
  rating?: number | null;
  dimmed?: boolean;
  scale?: number;
  /** Drawn on top of it. */
  children?: ReactNode;
}) {
  const format = useFormat();
  const { width, height } = spineSize({ ...book, format: kind });
  const { spine, ink } = coverTones(
    toneOf(book.thumbnailUrl) ?? coverColor(book.id),
  );
  const back = (
    <>
      <span className="flex min-h-0 flex-1 items-center">
        <span className="max-h-full truncate font-semibold font-serif leading-none [text-orientation:sideways] [writing-mode:vertical-rl]">
          {book.title}
        </span>
      </span>
      {rating !== null && (
        <span className="mt-1 flex flex-col items-center font-semibold text-[11px] leading-3">
          <Star size={10} strokeWidth={0} className="fill-current" />
          {format.number(rating)}
        </span>
      )}
    </>
  );
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex flex-col items-center forced-colors:border [transition:opacity_var(--d-quick),translate_var(--d-snap)_var(--ease-snap)]",
        "group-focus-visible/book:-translate-y-4 group-hover/book:-translate-y-3 group-focus-visible/book:outline-[2.5px] group-focus-visible/book:outline-accent group-focus-visible/book:outline-offset-3",
        dimmed &&
          "opacity-20 group-focus-visible/book:opacity-100 group-hover/book:opacity-100",
        kind === "ebook" &&
          // The dark page is nearly as dark as the device.
          "rounded-t-[7px] rounded-b-[3px] bg-device px-1 pt-1 text-white shadow-[inset_0_0_0_1px_var(--color-device-edge)]",
        kind === "audiobook" && "rounded-t-[12px] rounded-b-[5px] pt-3",
        kind !== "ebook" &&
          kind !== "audiobook" && [
            "rounded-t-[2px] rounded-b-[1px] py-3",
            band,
          ],
      )}
      style={{
        width: Math.round(width * scale),
        height: Math.round(height * scale),
        fontSize: 12 * scale,
        ...(kind !== "ebook" && {
          background: `${kind === "audiobook" ? cased : bound}, ${spine}`,
          color: ink,
        }),
      }}
    >
      {kind === "ebook" ? (
        <span
          className="flex min-h-0 w-full flex-1 flex-col items-center rounded py-1.5"
          style={{ background: spine, color: ink }}
        >
          {back}
        </span>
      ) : (
        back
      )}
      {kind === "ebook" && (
        <FormatIcon format="ebook" size={16} className="my-2" />
      )}
      {kind === "audiobook" && (
        <span className="my-1 flex size-6 items-center justify-center rounded-full bg-white text-pine">
          <FormatIcon format="audiobook" size={14} strokeWidth={2.2} />
        </span>
      )}
      {children}
    </span>
  );
}
