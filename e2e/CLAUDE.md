# End-to-end tests (`e2e`)

- Import `test` from `fixtures.ts`: each test gets its own production server with an empty `DATA_DIR`, so tests must not depend on each other.
- `setupAdmin(page)` creates the admin through the API and leaves the page signed in; `createMember(page)` adds a member.
- Every spec runs in two projects, desktop Chromium and an iPhone-sized WebKit. Use role-based locators, which ignore hidden duplicates (sidebar and tab bar).
- A flaky test fails CI, also when its retry passes.
- Midnight can pass during a test. One that states today's day, or days counted from it, starts with `stopClock(page)` from `fixtures.ts` and takes every day from the moment it returns (`today(now)`), never from a second look at the clock.
- Do not press Escape the moment a dialog appears over a page, since it still goes to the page: close the dialog with its button. Over another dialog it is safe.
- Dismiss a toast with `dismissToast` from `toast.ts` before clicking what may lie under it.

## Screenshots

- `pnpm screenshots` retakes the web app's pictures in `wiki/images/`, which `README.md` and the wiki show, from a `DEMO=on` server. Run it after a change that shows on the Library, book, Reading, Statistics or Loans pages.
- It is not a test: the demo asks the real catalogues for covers.
- The phone apps' pictures (`wiki/images/app-*.webp`) are taken by hand in the simulators, signed in to a `DEMO=on` server as `mara@example.com`.
