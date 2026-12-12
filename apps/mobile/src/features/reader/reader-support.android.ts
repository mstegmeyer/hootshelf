export type VisibleRange = { start: number; end: number };

export function onCenterTap(_listener: () => void): { remove(): void } {
  return { remove() {} };
}

export function onVisibleRange(_listener: (range: VisibleRange) => void): {
  remove(): void;
} {
  return { remove() {} };
}

export async function deviceAppearance(): Promise<"light" | "dark"> {
  return "light";
}
