# Server (`apps/server`)

Paths are relative to this folder unless they start with `apps/` or `packages/`.

## Commands

- Run one test file: `pnpm --filter @hootshelf/server exec vitest run src/features/users`
- After editing `src/db/schema.ts`, run `pnpm db:generate` and commit the SQL in `drizzle/`; migrations run on server start. `src/db/schema.test.ts` checks that they build what `schema.ts` describes.
- A migration on main never changes, since databases that ran it skip it: fix it with a new one. CI checks this.
- After changing an `/api/v1` route or schema, run `pnpm openapi:snapshot` and commit `openapi.json`; `src/api/openapi.test.ts` compares it with the app. CI fails pull requests with incompatible changes, unless a deliberate break (such as a 2.0) has the label `breaking-api`. What 2.0 will break is listed in `UPGRADE-2.0.md`: add what you deprecate.

## What the phone app follows

- The phone answers read routes from its own copy, with the queries in `apps/mobile/src/data/` or `packages/queries`, and parity tests compare them with this server. When a rule behind such a route changes, change both sides in the same commit.
- `apps/mobile/src/data/apply.ts` applies offline changes as the services here would, and `apps/mobile/src/data/share.ts` is a copy of `src/features/reading/share.ts`: change them together too.
- A new table or column fails `src/features/sync/sync.test.ts` until you decide whether phones get it (`formats` or `neverExported` in `src/features/sync/service.ts`).
- From 1.0.0 on, every 1.x app works with every 1.x server. `formats` in `src/features/sync/service.ts` keeps every format since the one of 1.0.0. A new sync format is only for new tables or columns; that the server understands something new in a request is a flag in `capabilities` of `GET /instance`. The app's side is under "Older servers" in `apps/mobile/CLAUDE.md`.

## Features and routes

- One folder per feature, `src/features/<feature>/`, with `routes.ts`, `service.ts` and `<feature>.test.ts`: copy `src/features/users/`. A large feature has a file and a test per job instead of one service, as `reading/` does.
- Mount the feature's router with one line in `src/features/index.ts`. Everything there is under `/api/v1` and needs a signed-in user (`c.var.user`); admin-only routes use `requireAdmin` from `src/api/guards.ts`.
- A route that works without sign-in is mounted before `requireUser` in `src/app.ts` and added to `publicRoutes` in `src/api/access.test.ts`, which checks that every other route answers 401 without a session.
- Use `createRouter()` from `src/api/router.ts` and `createRoute` from `@hono/zod-openapi`, chained, so that the web and phone clients get their types. Responses use `json()`, `errors` and, for bytes, `binary()` from `src/api/openapi.ts`.
- Lists use cursor pagination from `src/api/pagination.ts`: query `PaginationQuery`, response `page(Item)` = `{ items, nextCursor, total }`, built with `toPage` (which leaves `total` to you) and `decodeCursor`.

## Errors

- Throw `new ApiError(status, code, message)`; every `/api/v1` error is `{ error: { code, message } }`. A failed Zod validation becomes a 400 `validation_failed` by itself, or the code that a custom issue names in `params.code`.
- A rule that a client may need to tell apart gets its own code in `errorCodes` (`src/api/errors.ts`), named in the route's description. `bad_request` and `conflict` are only for what no rule names.
- Routes that take files or ask the catalogues add `fileErrors` or `catalogueErrors` from `src/api/openapi.ts`. The API's conventions (errors, days, sending a change again) are stated in `apiDescription` there.

## Settings, folders and time

- `main.ts` builds the `Deps` (`src/deps.ts`: `config`, `paths`, `clock`, `db`, `auth`, `startId`) once, and `createApp(deps)` puts each on `c.var`. Routes read them there; a service takes only the parts it uses as arguments, or `Pick<Deps, ...>` when it needs several.
- Only `loadConfig` in `src/config.ts` reads `process.env`. Folders come from `paths`; never derive one from the database file.
- Take "now" from `clock.now()`, never from `Date.now()` or `new Date()`; only the column defaults in `src/db/schema.ts` do otherwise.
- A day always comes from the client, in its calendar: the server has no today of its own (only the demo's `serverToday` and the backup's UTC day).

## Database

- Database work is synchronous (`better-sqlite3`): use `.get()`, `.all()`, `.run()` and `countRows` (`src/db/client.ts`), never `await` on a query builder, `db.$count` or `Promise.all` over queries. `src/db/sync.test.ts` checks this.
- A function that only touches the database is not `async`. Where there is real I/O (files, catalogues, images, Better Auth), the database work stays in synchronous blocks outside or after the waits.
- Writes that must stay consistent run inside `db.transaction(...)`, and a transaction never spans an `await`.
- Ids are text UUIDs, timestamps integer milliseconds (also in API responses), days `YYYY-MM-DD` text.
- Foreign keys restrict deletes, except for pure children (cascade) and optional references (set null), so services delete dependants deliberately.

## Books' files

- E-books are stored under `paths.ebookDir` (`src/features/ebooks/store.ts`), audiobooks under `paths.audiobookDir` (`src/features/audiobooks/store.ts`). Both use the naming, duplicate checks and replacement in `src/features/files/`; the patterns that name them are in `src/features/file-patterns/`.
- An audiobook is a `book_file` row of format `audio`, with its files in `audio_track` and its chapters in `audio_chapter`. Its `path` is its only file, or the folder it has for itself: everything in that folder moves and goes with it. Rows from before the patterns name the folder of a single file too. No two audio files side by side differ only in their endings. While a book has one, the book's `duration` is the audiobook's.
- Code that switches on a file's format names the `audio` case.
- Call `readEpubFile` and `writeEpubFile` from `src/features/books/epub-files.ts`, never `readEpub` or `writeEpub`: an EPUB is unpacked and packed only in a worker thread, one file at a time. A file can wait there for long, so check afterwards what may have changed.
- Changes to one book's e-books take turns with `inTurn` (`src/features/files/turns.ts`). Changes to its audiobook, and sending a track, take turns under `audiobookTurn(bookId)`; ask for no other turn in one, as a turn that waits for itself never ends.
- A new place for an audiobook comes from `placeAudiobook` and is taken with `holdName` before the next `await`, until the change is committed or undone: no other book gets the name, and `removeEmptyParents` leaves the folders on the way to it.
- Every change of a stored file is recorded with `recordPending` before its first file operation and forgotten in the transaction that commits it (`src/features/files/replacements.ts`), so that the next start undoes what a stop interrupted. A change of a file that is stored already begins with `undoPending`, for what an earlier one could not undo.
- Files come in as an upload (`src/features/uploads/`), kept under `<audiobookDir>/_uploads` and sent in pieces, or named from `<audiobookDir>/_import`; `POST /books` and `POST /books/{id}/files` take its id as `upload` and delete it. Only an admin's batch imports of e-books (`batch.ts`, from `<ebookDir>/_import` and, deprecated, the audiobooks' one) and audiobooks (`audiobook-batch.ts`) add files without one.
- A stored file is a resource under `/files/{fileId}` (`src/features/files/`): an e-book downloads there, an audiobook lists its tracks at `/files/{fileId}/tracks`. A book's detail gives each file's `url`.

## Reading progress

- An entry holds a page or a time in milliseconds, never both. The latest entry is decided by share of the book, so that pages and times compare: `shareOf` in `packages/core`, in SQL `src/features/reading/share.ts`.
- Whether an `automatic` entry counts is `raisesProgress` in `packages/core`, which the phone uses too.

## Imports and dependencies

- Imports have explicit `.ts` extensions, because Node runs the sources directly in dev.
- Runtime libraries are devDependencies, because production runs the bundles in `dist/`. Only native modules belong in `dependencies` and in `external` of `rolldown.config.ts`.

## Tests

- `createTestApp(env, { clock })` from `src/test/app.ts` gives an app on an empty temporary database with `env` as its settings: its `Deps`, `request`, `setupAdmin` (returns a bearer token), `signIn` and helpers for uploads.
- For a time that the test sets, pass `testClock(at)` from `src/test/clock.ts`.
