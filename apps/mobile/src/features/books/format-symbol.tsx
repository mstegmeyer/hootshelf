import { PlatformSymbol } from "../shell/symbol.tsx";

const symbols = {
  print: "book.closed",
  ebook: "ipad",
  audiobook: "headphones",
} as const;

export type Format = keyof typeof symbols;

/**
 * A book format's pictogram, as the web's. It has no name of its own: what
 * holds it is labelled with the words.
 */
export function FormatSymbol({
  format,
  size,
  color,
}: {
  format: Format;
  size: number;
  color?: string;
}) {
  return (
    <PlatformSymbol name={symbols[format]} size={size} color={color} contain />
  );
}
