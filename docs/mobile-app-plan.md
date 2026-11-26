# Hootshelf mobile app: React Native with offline use

## Context

Today's iOS app (`apps/ios`) is a web view around the web interface. It has no native navigation or gestures, screens load slowly, and nothing works without the server. It is replaced by a React Native (Expo) app, iOS first and Android later, that keeps the whole library on the phone, readable and searchable offline, and queues a few kinds of changes until the server is reachable. The web interface stays as it is.

## The idea that explains the design

The server publishes a **versioned copy of its library data**. The phone keeps that copy in SQLite and **every screen reads only from it**, online or not. Changes that may happen offline go into a **queue** that is sent before each refresh. Everything else calls the API directly and is unavailable offline.

Rejected: running the server's own query code on the phone. It ties the app to the server's internal tables, so any server update would break phones that have not updated yet.

## Decided by you

- Offline: the full library is readable and searchable. Queued changes: reading status, progress, finishing a book, lending, returning. All else needs the server.
- A change the server refuses later stays in a "Not sent" list with the reason until you discard it.
- An offline scan of an unknown ISBN goes on a "To add" list together with where it goes (library copy and place, borrowed, or want to read). Back online, each entry is confirmed against the lookup result.
- Sessions last 90 days without use (server-wide, browsers included).
- Signing out with unsent changes warns, then discards them and the phone's copy.
- Places, Genres, Account and Users become native screens, built last.
- Every member's reading entries are on every phone.
- Search and sorting treat umlauts and accents like their base letters and ignore case for all letters (server and phone; "Mueller" does not find "Müller").
- Being offline or having unsent changes shows as a badge on the avatar button, with the details in its menu; no line under the screen titles.
- The screen for rooms, shelves and boxes is called "Locations", as on the web.
- Deleting a location always asks for confirmation, in the app and on the web.
- Every password field supports password managers; none switches autofill off.

## Behaviour I assumed (say if any should differ)

1. Offline, actions that need the server are shown disabled with a short hint, not hidden.
2. Unsent changes carry a "waiting to send" mark where they show.
3. Progress logged offline is still attached to its read-through if that was finished or abandoned elsewhere meanwhile (the server refuses this today).
4. Returning a loan that was already returned elsewhere on another date counts as done; the server's date stays.
5. A status change or finish made on outdated information (the book's reading state changed elsewhere since the last refresh) is refused and lands in "Not sent".
6. An expired session keeps the phone's data; the same person signing in continues. Someone else signing in gets the sign-out warning and wipe. The "To add" list is wiped with the rest and lives on that phone only.
7. The language follows the phone's setting; no in-app switch.
8. Light appearance only, as on the web.
9. Thumbnails of all covers download on Wi-Fi only (estimated 50 to 100 MB for 3,000 books); full-size covers load when viewed.
10. Native controls replace drawn ones: system tab bar with four tabs and "+" in the Library's navigation bar (the board has a centre button), large titles, header search, system sheets, system font for interface text with Literata for titles. To be revisited on the device after Phase 2.
11. Sign-in as on the `AppConnect` board (address, email, password in the app); first-run setup is a small native form.
12. Until cutover the new app installs next to the current one under a temporary bundle id.
13. The avatar's menu lists what the badge stands for: offline with the time of the last refresh, the number of changes waiting, the "Not sent" list, and "update the app" or "update the server" when the two share no sync format. Refused changes and a format mismatch use an attention colour; offline and waiting changes a neutral one.
14. Connecting takes two steps: the address is checked first, and the email and password fields appear once the server is found. There is no "Read the setup guide" link.
15. Signing out always asks for confirmation, because it removes the copy from the phone, and names the unsent changes if there are any.
16. After an expired session the sign-in screen says so in one line.
17. Navigation bar buttons keep the system's colour.
18. A queued change that depends on a refused one is refused too, and each is discarded separately in "Not sent".

## Stack

- Expo SDK 58 (React Native 0.88, React 19.3), Expo Router with the system tab bar and native stack. Built locally with Xcode; the `ios/` folder is generated and not committed.
- Local data: expo-sqlite with Drizzle, same version as the server. Own queue; TanStack DB is still a release candidate.
- Online-only calls: Hono's typed client inside TanStack Query, as `apps/web/src/lib/api.ts` does, with a bearer token from the keychain and no cookies. No Better Auth Expo plugin needed.
- Plain StyleSheet with the tokens of `apps/web/src/styles.css` (NativeWind for Tailwind 4 is not production-ready).
- expo-camera for scanning, expo-image and expo-file-system for covers, FlashList for the grid, i18next with the web's locale files moved to a shared `packages/locales`.
- Tests: Vitest on Node for the data module, Maestro flows on the simulator for screens.

## Server changes

1. **`features/sync/`, `POST /api/v1/sync/pull`.** The phone sends the content hash it holds per table; the server returns only the tables that differ, all read at one moment, compressed. An explicit column list decides what leaves the server; emails, roles, password hashes and sessions never do. A test walks `db/schema.ts` and fails when a table or column is neither exported nor explicitly excluded, so a future feature cannot silently fall out of sync. Hashes instead of a change log because deletes, cascades and the re-insert of ISBNs on every book edit happen where service code cannot see them. Cost: a changed table is resent whole; measure on the real library and split `book` into buckets if needed.
2. **`GET /api/v1/instance` gains `syncFormats`.** App and server work together only on a format both know. On a mismatch the app stays readable, keeps queuing, sends nothing, and says which side to update.
3. **Replay-safe reading and loan writes** (`features/reading`, `features/loans`): optional ids made by the phone and "what the phone last saw" conditions. A repeated request succeeds; an outdated one gets 409 `reading_changed`. All optional, so the web is unaffected.
4. **90-day sessions** in `auth.ts`.

## App layout (`apps/mobile`)

- `src/data/`: no Expo imports, so it runs in Node tests. Local tables, importer, read queries (library list with search, filters and sorts; reading lists; loans; statistics; the derived values of `features/books/service.ts:182-376`, `features/reading/service.ts:377-394`, `features/statistics/service.ts`), queue, optimistic apply, refresh loop.
- `src/app/`: routes. `src/features/<feature>/`: components, as in the web app.
- Address rules ported from `apps/ios/Hootshelf/Server.swift` with tests; the same plain-HTTP exceptions as `apps/ios/Info.plist` through the app config.

## Phases (each ends in something verifiable)

0. **Groundwork**
   - 0.1 Spike on a throwaway branch: Expo SDK 58 in this pnpm 12 and TypeScript 7 workspace, Drizzle's expo-sqlite driver at the server's version, file upload through the Hono client. Decides fallbacks before anything is built on them.
   - 0.2 Sync endpoint and `syncFormats`.
   - 0.3 Replay-safe writes and 90-day sessions.
1. **Skeleton**: scaffold, CI job (typecheck, tests, simulator build), connect, sign-in, setup, compatibility check, empty tabs.
2. **Offline reading**
   - 2.1 Data module with parity tests: each phone query is compared with the API's answer on the same data, using `createTestApp` from `apps/server/src/test/app.ts`.
   - 2.2 Library and Book screens, cover download.
   - 2.3 Reading, Loans and Statistics screens.
3. **Queued changes**: queue, optimistic apply, "Not sent" list, pending marks, sign-out warning; status buttons, progress sheet, finish, lend, return.
4. **Actions that need the server**
   - 4.1 Scan and add, duplicate questions, offline scan with the "To add" list.
   - 4.2 Book editing, copies, covers, e-book download and upload, start date, clear status.
   - 4.3 Loan editing, borrowed books, People.
5. **Management**: Places, Genres, Account, Users.
6. **Cutover**: take over bundle id `dev.stegmeyer.hootshelf`; delete `apps/ios` and the web's bridge (`apps/web/src/lib/app-shell.ts`, the `/scan` route, in-app branches); replace `.github/workflows/ios.yml`; update README and CLAUDE.md.
7. **Android** (later): emulator run, platform differences, scanner engine, APK.

The app is useful on its own after Phase 2 (read-only offline). The offline level you chose is complete after Phase 3.

## How the work is run

- Opus agents build the server changes, the data module and the screens. Sonnet agents take mechanical work: the locale move, the address-rule port, management screens, test scaffolding. I write the briefs, review every diff and check each phase on the simulator.
- Small commits on main as so far, no AI attribution. Nothing existing changes until cutover except the additive server changes and the locale move.
- Behaviour doubts are collected and asked before the affected part is built.
- This plan is saved as `docs/mobile-app-plan.md` until cutover so later sessions work from it.

## Verification

- Server: `pnpm --filter @hootshelf/server exec vitest run src/features/sync` (and `reading`, `loans`); the web's e2e suite stays green.
- Data module: `pnpm --filter @hootshelf/mobile test`, including parity, lost-response and refusal cases.
- App: run on the simulator against the local server; stop the server to check offline reading and queuing, start it to watch the queue drain. Final check per phase on your iPhone in airplane mode.

## Risks

- Tooling fit (TypeScript 7, pnpm 12, Drizzle driver): settled by the spike.
- Phone results drifting from the server's rules: parity tests in CI.
- Drizzle's expo driver may leak prepared statements: check memory on a 3,000-book library in Phase 2.
