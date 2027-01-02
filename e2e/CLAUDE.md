# End-to-end tests (`e2e`)

- Import `test` from `fixtures.ts`: each test gets its own production server with an empty `DATA_DIR`, so tests must not depend on each other.
- `setupAdmin(page)` creates the admin through the API and leaves the page signed in; `createMember(page)` adds a member.
- Every spec runs in two projects, desktop Chromium and an iPhone-sized WebKit. Use role-based locators, which ignore hidden duplicates (sidebar and tab bar).
- A flaky test fails CI, also when its retry passes.
- Midnight and the new year can pass during a test. One that states today's day or year, or days counted from today, starts with `stopClock(page)` from `fixtures.ts` and takes every day and year from the moment it returns (`today(now)`, `now.getFullYear()`), never from a second look at the clock.
- A test that seeds days of "this year" (`${year}-02-03`) stops the clock at `december` instead (`stopClock(page, december)`): early in a year such days lie ahead, and the server refuses days in the future.
- Do not press Escape the moment a dialog appears over a page, since it still goes to the page: close the dialog with its button. Over another dialog it is safe.
- Look for a message with `toasts(page)` from `toast.ts`, since it also stands in the live region for a second. Dismiss it with `dismissToast` before clicking what may lie under it.
- Tests run with reduced motion, and what closes is gone at once. One about something that moves sets `reducedMotion: "no-preference"`, one about how something leaves `fadesOut: true`.
- A reload lets a request through that a route holds back: abort it first. Before letting it through after leaving a page, wait for the next page's heading.

## Screenshots

- `pnpm screenshots` retakes the web app's pictures in `wiki/images/`, which `README.md` and the wiki show, from a `DEMO=on` server. Run it after a change that shows on the Today, Library, book, Journal or People pages, in the player or the reader, on a shared wishlist or on the "Files & folders" and "Import audiobooks" settings pages.
- It is not a test: the demo asks the real catalogues for covers.
- The phone apps' pictures (`wiki/images/app-*.webp`) are taken by hand in the simulators, signed in to a `DEMO=on` server as `mara@example.com`.
