/**
 * Keeps a finger that came down while a button ignored presses from pressing
 * it by lifting later, when the button may already offer something else. A
 * screen reader and a keyboard press without a finger and are let through.
 */
export function createPressGuard() {
  let ignored = false;
  return {
    fingerDown(ignoresPress: boolean) {
      ignored = ignoresPress;
    },
    fingerUp() {
      // React Native reports a long touch's end just before its press.
      queueMicrotask(() => {
        ignored = false;
      });
    },
    letsThrough: () => !ignored,
  };
}
