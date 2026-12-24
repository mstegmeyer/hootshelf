// The list of a check, line by line: one flat list, so that the headings can
// stay on top while their rows scroll.

import type { CheckRow, OpenCheck } from "./shelf-check.ts";
import { isOpen, type ShelfGroup } from "./shelf-check-rules.ts";

export type ShelfLine =
  | {
      type: "group";
      key: string;
      group: ShelfGroup;
      /** Lent copies, and in the other groups differences still open. */
      count: number;
    }
  | { type: "place"; key: string; locationId: string }
  | {
      type: "row";
      key: string;
      group: ShelfGroup;
      row: CheckRow;
      isHere: boolean;
      first: boolean;
      last: boolean;
    };

const groups: ShelfGroup[] = [
  "missing",
  "elsewhere",
  "unknown",
  "lent",
  "here",
];

/**
 * The lines of a check. A row stays in the group it had in `opened`, the rows
 * as the list was opened, so that nothing moves under the thumb. "Here" shows
 * its rows only when it is unfolded.
 */
export function shelfLines(
  { rows, scope, found }: Pick<OpenCheck, "rows" | "scope" | "found">,
  opened: CheckRow[],
  hereUnfolded: boolean,
): ShelfLine[] {
  const groupWhenOpened = new Map(opened.map((row) => [row.key, row.group]));
  const shown = [
    ...rows.map((row) => ({ row, isHere: row.group === "here" })),
    // A borrowed book has no copy to be missing once its scan is taken back.
    ...opened
      .filter(
        ({ key, group, copy }) =>
          group === "here" &&
          copy === null &&
          !rows.some((row) => row.key === key),
      )
      .map((row) => ({ row, isHere: false })),
  ];

  return groups.flatMap((group) => {
    const lines = shown.filter(
      ({ row }) => (groupWhenOpened.get(row.key) ?? row.group) === group,
    );
    if (lines.length === 0) return [];
    const card = (part: typeof lines) =>
      part.map(
        ({ row, isHere }, index): ShelfLine => ({
          type: "row",
          key: row.key,
          group,
          row,
          isHere,
          first: index === 0,
          last: index === part.length - 1,
        }),
      );
    const heading: ShelfLine = {
      type: "group",
      key: `group:${group}`,
      group,
      count:
        group === "here"
          ? found
          : lines.filter(({ row }) => group === "lent" || isOpen(row)).length,
    };
    if (group === "here" && !hereUnfolded) return [heading];
    const byPlace =
      scope.length > 1 && (group === "missing" || group === "here");
    if (!byPlace) return [heading, ...card(lines)];
    return [
      heading,
      ...card(lines.filter(({ row }) => row.placeBefore === null)),
      ...scope.flatMap(({ id }): ShelfLine[] => {
        const standing = card(
          lines.filter(({ row }) => row.placeBefore === id),
        );
        return standing.length > 0
          ? [
              { type: "place", key: `${group}:${id}`, locationId: id },
              ...standing,
            ]
          : [];
      }),
    ];
  });
}
