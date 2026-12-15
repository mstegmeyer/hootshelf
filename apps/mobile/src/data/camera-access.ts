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

/** No person answers a system dialog this fast; a quicker return means it never showed. */
const quickestAnswerMs = 300;

/**
 * Whether the system showed its dialog for a request. Android reports
 * "Ask every time" as denied without asking again, yet shows the dialog when
 * asked, and gives no sign of whether it did: when it does not, the request
 * resolves at once.
 */
export function systemAsked(result: CameraAccess, elapsedMs: number): boolean {
  return result.status === "granted" || elapsedMs >= quickestAnswerMs;
}
