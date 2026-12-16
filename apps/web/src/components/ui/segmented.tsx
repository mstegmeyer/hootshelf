import type { ReactNode } from "react";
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

const selectedDefault = "bg-surface font-semibold text-ink";
const idleDefault = "font-medium text-ink-nav disabled:text-control";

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
  } = props;
  const track = cn(
    "min-w-0 gap-0.5 rounded-[11px] bg-segment p-[3px]",
    className,
  );
  const segments = items.map((item) => {
    const selected = item.value === value;
    const classes = cn(
      "cursor-pointer rounded-lg",
      itemClassName,
      selected ? selectedClassName : idleClassName,
      item.className,
    );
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
          {item.label}
        </button>
      );
    }
    return (
      <label
        key={item.value}
        className={cn(
          classes,
          "relative has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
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
