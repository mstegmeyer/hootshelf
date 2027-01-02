import { coverColorIndex, coverFit, coverTones, toneOf } from "@hootshelf/core";
import { type ReactNode, useState } from "react";
import { cn } from "../../lib/cn";

/**
 * Shrinks the title until its longest word fits on a line. Words are never
 * broken: a cut wherever the cover ends leaves fragments like "Buddenbrook" +
 * "s", and hyphenation depends on the browser knowing the title's language.
 */
function fitTitle(title: HTMLElement | null) {
  const box = title?.parentElement;
  if (!title || !box) return;
  const fit = () => {
    title.style.zoom = "";
    const style = getComputedStyle(title);
    const available =
      title.clientWidth -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight);
    // With words unbroken, the widest line is the longest word if it overflows.
    const text = document.createRange();
    text.selectNodeContents(title);
    // The range is measured after transforms, such as a dialog's opening scale.
    const scale = title.getBoundingClientRect().width / title.offsetWidth;
    const ratio = (available * scale) / text.getBoundingClientRect().width;
    if (ratio < 1) title.style.zoom = String(Math.floor(ratio * 100) / 100);
  };
  const observer = new ResizeObserver(fit);
  observer.observe(box);
  document.fonts.ready.then(fit);
  return () => observer.disconnect();
}

/** Cloth colours for books without a cover image, or whose cover has no tone. */
export const coverColors = [
  "#6e2f2a",
  "#8a5a1f",
  "#2e4a62",
  "#3f5e6b",
  "#2f4a3e",
  "#7b6a4a",
  "#5b3a5e",
  "#262626",
  "#a0522d",
  "#36514a",
  "#6b5b4b",
  "#9a6b1f",
  "#7a4458",
  "#1f4a5c",
  "#4a4a4a",
  "#6a4a2e",
];

export function coverColor(seed: string) {
  return coverColors[coverColorIndex(seed, coverColors.length)] as string;
}

function placeColor(id: string, imageUrl: string | null, colorIndex?: number) {
  const tone = toneOf(imageUrl);
  if (tone) return coverTones(tone).spine;
  return colorIndex === undefined ? coverColor(id) : coverColors[colorIndex];
}

const sizes = {
  grid: {
    box: "rounded-[2px_4px_4px_2px] px-2 pt-2.5 pb-2 pl-3 shadow-[inset_4px_0_0_rgba(0,0,0,0.16)] md:rounded-[3px_5px_5px_3px] md:px-3 md:pt-3.5 md:pb-3 md:pl-[18px] md:shadow-[inset_6px_0_0_rgba(0,0,0,0.16)]",
    title:
      "pr-3.5 text-[13px] leading-4 md:pr-5 md:text-base md:leading-5 [text-wrap:balance]",
    author: "hidden md:block text-[11px] leading-[14px]",
  },
  page: {
    box: "w-[112px] h-[168px] rounded-[2px_5px_5px_2px] px-2.5 pt-3 pb-2.5 pl-3.5 shadow-[inset_5px_0_0_rgba(0,0,0,0.16)] md:w-[232px] md:h-[348px] md:rounded-[3px_6px_6px_3px] md:px-4 md:pt-5 md:pb-4 md:pl-6 md:shadow-[inset_8px_0_0_rgba(0,0,0,0.16)]",
    title: "text-sm leading-[17px] md:text-[22px] md:leading-[27px]",
    author: "text-[11px] leading-[14px] md:text-xs md:leading-4",
  },
  small: {
    box: "w-16 h-24 rounded-[2px_4px_4px_2px] pt-2 pr-1.5 pb-1.5 pl-2.5 shadow-[inset_4px_0_0_rgba(0,0,0,0.16)]",
    title: "text-[11px] leading-[13px]",
    author: "hidden",
  },
  spine: {
    box: "w-7 h-[42px] rounded-[2px_3px_3px_2px] shadow-[inset_3px_0_0_rgba(0,0,0,0.16)]",
    title: "hidden",
    author: "hidden",
  },
};

/**
 * Fades in when it has loaded. Keyed by its book: another cover of the same
 * book takes the old one's place when it is there, without a fade.
 */
function CoverImage({ url }: { url: string }) {
  // Kept with its address, since the next cover may have another shape.
  const [shown, setShown] = useState<{
    url: string;
    fit: "cover" | "contain";
  }>();
  const fit = shown?.url === url ? shown.fit : "cover";
  const show = ({
    naturalWidth: width,
    naturalHeight: height,
  }: HTMLImageElement) => setShown({ url, fit: coverFit({ width, height }) });
  return (
    <img
      // One that the browser still has shows at once instead of fading in again.
      ref={(image) => {
        if (!shown && image?.complete && image.naturalWidth > 0) show(image);
      }}
      src={url}
      alt=""
      draggable={false}
      loading="lazy"
      onLoad={(event) => show(event.currentTarget)}
      className={cn(
        "absolute inset-0 size-full transition-opacity",
        fit === "contain" ? "object-contain" : "object-cover",
        !shown && "opacity-0",
      )}
    />
  );
}

/**
 * The cover image, or a cloth-coloured stand-in showing title and author. Until
 * the image is there, its place has the cover's own colour.
 * Decorative: the title is always shown as text next to it.
 */
export function BookCover({
  id,
  title,
  authors,
  imageUrl,
  smallUrl = null,
  size,
  travels = false,
  colorIndex,
  className,
  children,
}: {
  id: string;
  title: string;
  authors: string[];
  imageUrl: string | null;
  /** The same picture as the lists show it, which is often there already. */
  smallUrl?: string | null;
  size: keyof typeof sizes;
  /** Moves to the book's page and back when its link calls `travelTo`. */
  travels?: boolean;
  /** Where the book's id, which gives the colour, is not to be had. */
  colorIndex?: number;
  className?: string;
  /** Badges drawn on top of the cover. */
  children?: ReactNode;
}) {
  const style = sizes[size];
  const firstUrl = smallUrl ?? imageUrl;
  return (
    <div
      className={cn(
        "relative flex shrink-0 flex-col justify-between overflow-hidden text-white",
        size === "grid" && "aspect-[2/3]",
        style.box,
        firstUrl && "p-0 md:p-0",
        className,
      )}
      style={{ background: placeColor(id, firstUrl, colorIndex) }}
      data-travels={travels ? id : undefined}
    >
      {firstUrl ? (
        <>
          {smallUrl && <CoverImage key={`small ${id}`} url={smallUrl} />}
          {imageUrl && <CoverImage key={id} url={imageUrl} />}
        </>
      ) : (
        <>
          <span
            key={title}
            ref={fitTitle}
            aria-hidden
            className={cn("font-semibold font-serif", style.title)}
          >
            {title}
          </span>
          <span
            aria-hidden
            className={cn(
              "font-medium uppercase tracking-[0.04em]",
              style.author,
            )}
          >
            {authors.join(", ")}
          </span>
        </>
      )}
      {children}
    </div>
  );
}
