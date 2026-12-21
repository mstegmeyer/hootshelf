/** Whether the file claims to be an image: the cheap check before decoding. */
export function isImageFile(file: { type: string }) {
  return file.type.startsWith("image/");
}

/** Whether the browser can decode the image, which its preview needs. */
export function canDecodeImage(file: Blob) {
  return new Promise<boolean>((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const done = (ok: boolean) => {
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    image.onload = () => done(true);
    image.onerror = () => done(false);
    image.src = url;
  });
}

/** Whether a chosen cover file is an image the browser can show. */
export async function isUsableCover(file: File) {
  return isImageFile(file) && (await canDecodeImage(file));
}
