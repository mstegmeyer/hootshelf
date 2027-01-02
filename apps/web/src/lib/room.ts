import { coverTones } from "@hootshelf/core";
import { useLayoutEffect } from "react";
import { pageColors, pine, setEdges } from "./theme";

/** The colour of the menu and the head of a page; pine without a book. */
export const roomColor = (tone: string | null): string =>
  tone ? coverTones(tone).deep : pine;

type RoomDocument = NonNullable<Parameters<typeof setEdges>[1]> & {
  documentElement: {
    style: {
      setProperty(name: string, value: string): void;
      removeProperty(name: string): unknown;
    };
  };
};

/** Gives the room the colour of a cover's tone, or with null its own again. */
export function colourRoom(tone: string | null, doc: RoomDocument = document) {
  const { style } = doc.documentElement;
  if (tone) style.setProperty("--room", roomColor(tone));
  else style.removeProperty("--room");
  setEdges({ room: roomColor(tone) }, doc);
}

/**
 * Colours the room after the open book for as long as the page shows. Without
 * a tone it is pine. `undefined` says that the book is not known yet and
 * changes nothing, so that the room does not turn green between two books.
 */
export function useRoom(tone: string | null | undefined) {
  useLayoutEffect(() => {
    if (tone !== undefined) colourRoom(tone);
  }, [tone]);
  useLayoutEffect(() => () => colourRoom(null), []);
}

const unframed = { page: pageColors.ground, isFramed: false };

/** Says that the menu and its frame stand around the page, for as long as they do. */
export function useFrame(isShown: boolean) {
  useLayoutEffect(() => {
    if (!isShown) return;
    setEdges({ page: pageColors.surface, isFramed: true });
    return () => setEdges(unframed);
  }, [isShown]);
}

/** Goes on beyond the window in the colour that the page around it has at its edges. */
export function EdgeColor({ color }: { color: string }) {
  useLayoutEffect(() => {
    document.body.style.backgroundColor = color;
    setEdges({ page: { light: color, dark: color } });
    return () => {
      document.body.style.backgroundColor = "";
      setEdges(unframed);
    };
  }, [color]);
  return null;
}
