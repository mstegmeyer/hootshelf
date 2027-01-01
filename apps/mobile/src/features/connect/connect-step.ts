/** Whether the phone can read a code: not without a camera or its permission. */
export type Camera = "available" | "refused" | "missing";

/** What the connect screen opens with. */
export function firstStep({
  link,
  server,
  camera,
}: {
  /** The server a link or a code leads to. */
  link?: string;
  /** The one the phone knows, empty for none. */
  server: string;
  camera: Camera;
}): "camera" | "address" | "signIn" {
  if (link || server) return "signIn";
  return camera === "available" ? "camera" : "address";
}
