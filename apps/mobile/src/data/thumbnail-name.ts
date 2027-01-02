/**
 * A cover's address as it was before it named the cover's tone. The picture is
 * the same, so what is kept under this one is not loaded again when the tone
 * becomes known.
 */
export const withoutTone = (coverAddress: string) =>
  coverAddress.replace(/&c=[^&]*/, "");

/**
 * The name of a thumbnail's file on the phone. Every address carries the
 * cover's version, so a file never goes stale.
 */
export const thumbnailName = (thumbnailUrl: string) =>
  withoutTone(thumbnailUrl).replace(/[^\w.-]+/g, "_");
