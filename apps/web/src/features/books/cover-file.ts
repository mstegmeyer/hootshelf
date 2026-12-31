/** The image types the server takes, for a file input's `accept`. */
export const coverTypes = "image/jpeg,image/png,image/webp,image/gif";

/** Whether the file claims to be an image: the cheap check before decoding. */
export function isImageFile(file: { type: string }) {
  return file.type.startsWith("image/");
}

/** The longest side of the preview, which is only shown small. */
const previewSide = 600;

/**
 * A preview of a chosen cover, or null when the file is not an image the
 * browser can decode. The image is decoded and drawn again onto a canvas, so
 * what the page shows is a picture the browser made, never the chosen file's
 * own bytes; the caller sends the original file and revokes the address.
 */
export async function coverPreview(file: Blob): Promise<string | null> {
  if (!isImageFile(file)) return null;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(
        1,
        previewSide / Math.max(bitmap.width, bitmap.height),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const drawn = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve),
      );
      return drawn ? URL.createObjectURL(drawn) : null;
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
