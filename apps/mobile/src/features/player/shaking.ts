import { type NativeModuleType, requireNativeModule } from "expo";
import { type Motion, shakeDetector } from "../../data/shake.ts";

type ShakeNativeModule = NativeModuleType<{
  /** `at`, `x`, `y` and `z` of each reading, one after the other. */
  motion(event: { samples: number[] }): void;
}> & {
  stayAwake(ms: number): void;
};

// Looked up on use so a build without the native module still starts.
function native(): ShakeNativeModule | null {
  try {
    return requireNativeModule<ShakeNativeModule>("Shake");
  } catch {
    return null;
  }
}

function motionsOf(samples: number[]): Motion[] {
  const motions: Motion[] = [];
  for (let index = 0; index + 3 < samples.length; index += 4) {
    const [at = 0, x = 0, y = 0, z = 0] = samples.slice(index, index + 4);
    motions.push({ at, x, y, z });
  }
  return motions;
}

/**
 * Tells of every shake until the returned function is called, also while the
 * phone is locked, as long as the app runs there.
 */
export function onShake(listener: () => void): () => void {
  const isShake = shakeDetector();
  const sub = native()?.addListener("motion", ({ samples }) => {
    if (isShake(motionsOf(samples))) listener();
  });
  return () => sub?.remove();
}

/**
 * Keeps the app running without a sound for `ms`, or until nothing listens for
 * shaking any more. iOS allows only about half a minute of it.
 */
export function stayAwake(ms: number) {
  native()?.stayAwake(ms);
}
