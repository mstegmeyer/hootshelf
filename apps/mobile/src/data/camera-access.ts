/** The camera permission as the camera library reports it. */
export type CameraAccess = {
  /** "granted", "undetermined" (not asked yet) or "denied". */
  status: string;
  /** False once the system no longer shows its dialog, such as after a denial on iOS. */
  canAskAgain: boolean;
};

/**
 * What a camera screen does next:
 * - "loading": the permission is not read yet.
 * - "ask": the system dialog is due.
 * - "denied-retry": denied, but the system still lets the app ask again.
 * - "denied-settings": denied for good; only the system settings can allow it.
 * - "granted": the camera may be used.
 */
export type CameraStep =
  | "loading"
  | "ask"
  | "denied-retry"
  | "denied-settings"
  | "granted";

export function cameraStep(access: CameraAccess | null): CameraStep {
  if (access === null) return "loading";
  if (access.status === "granted") return "granted";
  if (access.status === "undetermined") return "ask";
  return access.canAskAgain ? "denied-retry" : "denied-settings";
}
