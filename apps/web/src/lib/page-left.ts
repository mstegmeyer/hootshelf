/** For requests that have to get through although the page is left. */
export const outlivesPage = { init: { keepalive: true } };

let leave = () => {};
let left: Promise<undefined>;
const stay = () => {
  left = new Promise((resolve) => {
    leave = () => resolve(undefined);
  });
};
stay();
// Tests import this in Node, which has no window.
globalThis.window?.addEventListener("pagehide", () => leave());
// The browser can bring the page back as it was.
globalThis.window?.addEventListener("pageshow", ({ persisted }) => {
  if (persisted) stay();
});

/** Within which a page that is being left says so. */
const leavingMs = 100;

/**
 * Waits for `work`, but no longer than the browser's page is there: what waits
 * then is never sent.
 */
export function whileHere<T>(work: Promise<T>): Promise<T | undefined> {
  const answer = work.catch(async (error) => {
    // Chromium fails the requests under way just before the page is left,
    // although they arrive.
    await new Promise((resolve) => setTimeout(resolve, leavingMs));
    throw error;
  });
  return Promise.race([answer, left]);
}
