type MarkStorage = Pick<Storage, "getItem" | "setItem">;

const key = "wishlist.marks";

/** The ids all go along in one request header, which has a size limit. */
export const maxMarks = 200;

/**
 * The marks this browser made. They outlive signing out: they are what lets a
 * visitor without an account take a mark back.
 */
export function myMarks(storage?: MarkStorage): string[] {
  try {
    return JSON.parse((storage ?? localStorage).getItem(key) ?? "[]");
  } catch {
    return [];
  }
}

export function rememberMark(id: string, storage?: MarkStorage) {
  try {
    const marks = [...myMarks(storage), id].slice(-maxMarks);
    (storage ?? localStorage).setItem(key, JSON.stringify(marks));
  } catch {
    // Without storage the mark is made all the same; it reads as "Taken".
  }
}

/** Not `crypto.randomUUID`, which a page served over plain http lacks. */
export function newMarkId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
