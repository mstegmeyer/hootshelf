import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import { cn } from "../../lib/cn";

export type SegmentedItem<T extends string> = {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  className?: string;
  /** A tooltip, for a view switch's segment that shows no text. */
  title?: string;
};

type Props<T extends string> = {
  items: readonly SegmentedItem<T>[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  /** The group's accessible name; without it the group is a plain `div`. */
  label?: string;
  className?: string;
  /** Classes for every segment: its size and shape. */
  itemClassName?: string;
  selectedClassName?: string;
  idleClassName?: string;
  thumbClassName?: string;
} & (
  | {
      /** A view switch: buttons with `aria-pressed`. */
      kind: "switch";
    }
  | {
      /** A choice: a radio group named `name`. */
      kind: "choice";
      name: string;
      inputClassName?: string;
    }
);

const selectedDefault = "text-ink";
const idleDefault = "text-ink-muted hover:text-ink disabled:text-control";

/**
 * Lies under the chosen segment, or the current entry of a menu. There it is a
 * new one after each choice, which comes from the one chosen before.
 */
export function Thumb({
  last,
  className,
}: {
  last: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const thumb = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const { parentElement: to, style } = thumb.current ?? {};
    const from = last.current;
    last.current = to ?? null;
    if (!from?.isConnected || !to || !style || from === to) return;
    style.setProperty("--from-x", `${from.offsetLeft - to.offsetLeft}px`);
    style.setProperty("--from-y", `${from.offsetTop - to.offsetTop}px`);
    style.setProperty("--from-width", `${from.offsetWidth}px`);
    style.setProperty("--from-height", `${from.offsetHeight}px`);
  }, [last]);
  return (
    <span
      ref={thumb}
      aria-hidden
      className={cn(
        "-z-10 absolute top-0 left-0 size-full animate-thumb rounded-[22px] bg-thumb shadow-sm forced-colors:border-3 forced-colors:border-[Highlight]",
        className,
      )}
    />
  );
}

/**
 * Segments on the `segment` track. A view switch is buttons with
 * `aria-pressed`; a choice is radios, drawn as labels over invisible inputs.
 */
export function Segmented<T extends string>(props: Props<T>) {
  const {
    items,
    value,
    onChange,
    label,
    className,
    itemClassName,
    selectedClassName = selectedDefault,
    idleClassName = idleDefault,
    thumbClassName,
  } = props;
  const last = useRef<HTMLElement>(null);
  const track = cn(
    "isolate min-w-0 gap-0.5 rounded-round bg-segment p-1 forced-colors:border",
    className,
  );
  const segments = items.map((item) => {
    const selected = item.value === value;
    const classes = cn(
      "relative cursor-pointer wrap-break-word rounded-[22px] font-semibold text-sm leading-tight transition-colors touch:min-h-11 min-h-9",
      itemClassName,
      selected ? selectedClassName : idleClassName,
      item.className,
    );
    const thumb = selected && <Thumb last={last} className={thumbClassName} />;
    if (props.kind === "switch") {
      return (
        <button
          key={item.value}
          type="button"
          title={item.title}
          aria-pressed={selected}
          disabled={item.disabled}
          onClick={() => onChange(item.value)}
          className={cn(classes, "disabled:cursor-default")}
        >
          {thumb}
          {item.label}
        </button>
      );
    }
    return (
      <label
        key={item.value}
        className={cn(
          classes,
          "has-[:focus-visible]:outline-[2.5px] has-[:focus-visible]:outline-accent",
        )}
      >
        <input
          type="radio"
          name={props.name}
          checked={selected}
          disabled={item.disabled}
          onChange={() => onChange(item.value)}
          className={
            props.inputClassName ??
            "absolute inset-0 size-full cursor-pointer opacity-0"
          }
        />
        {thumb}
        {item.label}
      </label>
    );
  });
  return label === undefined ? (
    <div className={track}>{segments}</div>
  ) : (
    <fieldset aria-label={label} className={track}>
      {segments}
    </fieldset>
  );
}
