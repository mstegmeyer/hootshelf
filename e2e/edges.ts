import { expect, type Page } from "@playwright/test";

/**
 * What stands at the upper and lower edge of the window, read from a picture of
 * it, and what the browser paints beyond them: behind its own bars, and where
 * somebody scrolls past the ends of the page.
 */
export async function edges(page: Page) {
  // The bar at the bottom casts its shadow as far as the edge.
  const style = "* { box-shadow: none !important }";
  const picture = await page.screenshot({ style });
  return page.evaluate(async (base64) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("no canvas");
    const painted = () =>
      `rgb(${[...context.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ")})`;

    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes]));
    const pixel = (y: number) => {
      // On the right, since the menu on the left is darker than the frame.
      context.drawImage(image, image.width - 3, y, 1, 1, 0, 0, 1, 1);
      return painted();
    };
    const fill = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return painted();
    };

    // As browsers choose: the first tag that applies and names a colour.
    const tag = [
      ...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
    ].find(
      ({ media, content }) =>
        matchMedia(media).matches && CSS.supports("color", content),
    );
    // The colour of <body> is that of the whole page, unless <html> has one.
    const [html, body] = [document.documentElement, document.body].map(
      (element) => getComputedStyle(element).backgroundColor,
    );
    const isClear = html === "rgba(0, 0, 0, 0)";
    return {
      top: pixel(1),
      bottom: pixel(image.height - 2),
      bars: tag ? fill(tag.content) : "none",
      beyond: fill((isClear ? body : html) ?? ""),
    };
  }, picture.toString("base64"));
}

/** Waits until this colour (`rgb(…)`) stands at the edges of the window and beyond them. */
export const expectEdges = (page: Page, color: string) =>
  expect
    .poll(() => edges(page))
    .toEqual({ top: color, bottom: color, bars: color, beyond: color });
