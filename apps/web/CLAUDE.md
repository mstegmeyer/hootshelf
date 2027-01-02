# Web app (`apps/web`)

- Routes are files in `src/routes/` (TanStack Router; `routeTree.gen.ts` is generated, not committed), signed-in pages under `src/routes/_app/`. A feature's components and queries go in `src/features/<feature>/`.
- Logic outside components gets a unit test next to it, `<name>.test.ts` (Vitest in Node, time zone Europe/Berlin). Screens are tested end to end in `e2e`.
- Call the API inside TanStack Query with `api` and `unwrap` from `src/lib/api.ts`, typed from the server's routes.
- Build query keys with `queryKeys` and invalidate through `invalidate`, both from `src/lib/query-keys.ts`; never write key arrays by hand.
- All interface text goes through `react-i18next` and lives in `packages/locales`; the rules are in the root `CLAUDE.md`.
- Format dates and numbers with `useFormat()` from `src/lib/format.ts`.
- Use the Tailwind tokens from `src/styles.css` and the primitives in `src/components/ui/`.
- Whatever moves takes its time and curve from `src/styles.css`, where reduced motion is dealt with for all of it. What opens over the page takes `ref={leaves}` from `src/components/ui/leaves.ts` and says under `data-leaving:` how it leaves.
- "Find or add" (`src/features/find/`) is the one search for books and people: a page gets no field of its own for them.
- A change that is saved when its page is left is sent with `outlivesPage` from `src/lib/page-left.ts`. Whatever changes a book's status calls `awaitMoves` from `src/features/reading/open-moves.ts` first.
- `t` of `useTranslation(["a", "b"])` looks only in the first namespace: name the other one (`t("b:key")`).
- An effect must not return `scrollIntoView()`, which is a promise in Chrome. Safari gives the focus to `main`, not to the button that was clicked.

## Audiobook player (`src/features/audiobooks/`)

- `player.tsx` is the provider at the app shell with the app's one `<audio>` element; components reach it with `usePlayer()` and `usePlayerTime()`.
- What the player does is in `player-controller.ts`, which has no React and gets its API calls (`player-calls.ts`), storage and clock passed in: change and test behaviour there. `media-session.ts` holds the lock screen's controls.
- It plays one track at a time; `timeline.ts` in `packages/core` maps the book's time in milliseconds to tracks and chapters.
- The interface shows the player's own time. The place is saved as a reading position with the time as its locator, progress as the day's `automatic` entry.
- What the player and the e-book reader share about logging progress is in `src/features/reading/tracking.ts` and `start-bar.tsx`.
