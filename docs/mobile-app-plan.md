# Hootshelf mobile app: React Native with offline use

## Context

The phone app (`apps/mobile`), for iPhone and Android, is a React Native (Expo) app that keeps the whole library on the phone, readable and searchable offline, and queues a few kinds of changes until the server is reachable. It replaced a web view around the web interface, which had no native navigation or gestures, loaded slowly and did nothing without the server.

## The idea that explains the design

The server publishes a **versioned copy of its library data**. The phone keeps that copy in SQLite and **every screen reads only from it**, online or not. Changes that may happen offline go into a **queue** that is sent before each refresh. Everything else calls the API directly and is unavailable offline.

Rejected: running the server's own query code on the phone. It ties the app to the server's internal tables, so any server update would break phones that have not updated yet.

## Decided by you

- Offline: the full library is readable and searchable. Queued changes: reading status, progress, finishing a book, lending, returning. All else needs the server.
- A change the server refuses later stays in a "Not sent" list with the reason until you discard it.
- An offline scan of an unknown ISBN goes on a "To add" list together with where it goes (library copy and place, borrowed, or want to read). Back online, each entry is confirmed against the lookup result.
- Sessions last 90 days without use (server-wide, browsers included).
- Signing out with unsent changes warns, then discards them and the phone's copy.
- Places, Genres, Account and Users are native screens.
- "Support Hootshelf" in the avatar menu opens a native screen with three one-time tips bought through the store. A tip unlocks nothing and is not sent to the server; there are no reminders.
- Every member's reading entries are on every phone.
- Search and sorting treat umlauts and accents like their base letters and ignore case for all letters (server and phone; "Mueller" does not find "Müller").
- Being offline or having unsent changes shows as a badge on the avatar button, with the details in its menu; no line under the screen titles.
- The screen for rooms, shelves and boxes is called "Locations", as on the web.
- Deleting a location always asks for confirmation, in the app and on the web.
- Every password field supports password managers; none switches autofill off.
- Android users install an APK from the GitHub release, signed with a key of yours kept as a repository secret. Checked on an emulator only; no Android phone was at hand.
- Larger screens (iPad, Android tablets, unfolded foldables): where the window is at least 660 points wide, Library, Reading and Loans keep their list on the left and show the chosen book on the right, and a book's page that has at least 720 points puts its sections in two columns. Narrower windows, such as a folded phone or a split-screen window, get the phone's layout. Checked on an iPad simulator and on Android emulators (tablet sizes and a foldable); no real tablet or foldable was at hand.
- E-books can be kept on the device: "Download" in a file's menu on the book's page, over any network, with progress and Cancel; and after each refresh the file of every book you are reading downloads by itself, on Wi-Fi only unless "Download on mobile data" is on (off by default). The Downloads screen in the avatar menu lists them with their sizes and total and removes one or all. Cancelling a download or removing one (also one still arriving) keeps the automatic pass from fetching that book again while it is being read; "Download" by hand brings it back. Signing out removes them; downloads run only while the app is open.
- Positions in e-books are kept per person and file on the server; the latest wins, silently. They travel by their own endpoint, outside the queue and its "Not sent" list.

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
10. Native controls replace drawn ones: system tab bar with four tabs and "+" in the Library's navigation bar (the board has a centre button), large titles, header search, system sheets, system font for interface text with Literata for titles.
11. Sign-in as on the `AppConnect` board (address, email, password in the app); first-run setup is a small native form.
12. The avatar's menu lists what the badge stands for: offline with the time of the last refresh, the number of changes waiting, the "Not sent" list, and "update the app" or "update the server" when the two share no sync format. Refused changes and a format mismatch use an attention colour; offline and waiting changes a neutral one.
13. Connecting takes two steps: the address is checked first, and the email and password fields appear once the server is found. There is no "Read the setup guide" link.
14. Signing out always asks for confirmation, because it removes the copy from the phone, and names the unsent changes if there are any.
15. After an expired session the sign-in screen says so in one line.
16. Navigation bar buttons keep the system's colour.
17. A queued change that depends on a refused one is refused too, and each is discarded separately in "Not sent".
18. Android follows its own conventions where iOS follows its own: a Material tab bar, the app's own buttons in the navigation bar, a centred dialog for choice menus and the system's date dialog.
19. Android cannot limit plain HTTP to local addresses, so its manifest allows it and the app's own address check is the only gate.
20. On Android, "Open with…" in an e-book's menu hands the file to another app, and closing the Library's search clears the query.
21. Phones stay upright; iPads, Android tablets and unfolded foldables (a smallest width of 600dp or more) rotate.
22. Folding, unfolding or resizing the window with a book open keeps that book open: the book beside the list becomes a page of its own and back.
23. With no book chosen, the right side says so. Each tab remembers its chosen book until the app closes.
24. Beside a list, the book's "Update from the catalogue" and "Edit" sit in a row above the book and scroll with it. In two columns, "Household reading" follows "Your reading" on the left.
25. Every other screen and every sheet keeps its content in a centred column of at most 640 points.
26. The tab bar stays where the system puts it: at the top on iPad, at the bottom on Android tablets.
27. A book's automatic file is the one read last among those that open on the device, else its EPUB if not copy-protected, else its PDF. PDFs count as openable on iOS only.
28. Removing the download of a book you are reading keeps it off the device until the book is no longer being read; downloading it by hand brings it back.
29. A downloaded file whose size on the server changes (also when a metadata edit rewrote the EPUB) is fetched again by the automatic pass, whether it came by hand or by itself; the old copy stays until the new one is complete. A downloaded file that leaves the library is deleted from the device.
30. The mobile-data switch belongs to the device and goes back to off when signing out.
31. Downloaded e-books are kept out of iCloud and Android backups.
32. An e-book row's actions are in one "…" menu: download or remove the download, share (iOS) or open with (Android), and delete the file from the library.

## Stack

- Expo SDK 58 (React Native 0.88, React 19.3), Expo Router with the system tab bar and native stack. Built locally with Xcode and with Gradle; the `ios/` and `android/` folders are generated and not committed.
- Local data: expo-sqlite with Drizzle, same version as the server. Own queue; TanStack DB is still a release candidate.
- Online-only calls: Hono's typed client inside TanStack Query, as `apps/web/src/lib/api.ts` does, with a bearer token from the keychain and no cookies. No Better Auth Expo plugin needed.
- Plain StyleSheet with the tokens of `apps/web/src/styles.css` (NativeWind for Tailwind 4 is not production-ready).
- expo-camera for scanning, expo-image and expo-file-system for covers, FlashList for the grid, i18next with the locale files shared with the web in `packages/locales`.
- Tests: Vitest on Node for the data module, with parity tests against the real server.

## Server side

1. **`features/sync/`, `POST /api/v1/sync/pull`.** The phone sends the content hash it holds per table; the server returns only the tables that differ, all read at one moment, compressed. An explicit column list decides what leaves the server; emails, roles, password hashes and sessions never do. A test walks `db/schema.ts` and fails when a table or column is neither exported nor explicitly excluded, so a future feature cannot silently fall out of sync. Hashes instead of a change log because deletes, cascades and the re-insert of ISBNs on every book edit happen where service code cannot see them. Cost: a changed table is resent whole; split `book` into buckets if that becomes too much.
2. **`GET /api/v1/instance` has `syncFormats`.** App and server work together only on a format both know. On a mismatch the app stays readable, keeps queuing, sends nothing, and says which side to update.
3. **Replay-safe reading and loan writes** (`features/reading`, `features/loans`): optional ids made by the phone and "what the phone last saw" conditions. A repeated request succeeds; an outdated one gets 409 `reading_changed`. All optional, so the web is unaffected.
4. **90-day sessions** in `auth.ts`.

## App layout (`apps/mobile`)

- `src/data/`: no Expo imports, so it runs in Node tests. Local tables, importer, read queries (library list with search, filters and sorts; reading lists; loans; statistics; the derived values of the books, reading and statistics services), queue, optimistic apply, refresh loop.
- `src/app/`: routes. `src/features/<feature>/`: components, as in the web app.
- `src/features/downloads/`: e-book files on the device. `modules/`: local Expo modules, linked by Expo's autolinking.
- Address rules in `src/data/server-address.ts` with tests; the matching plain-HTTP exceptions in `app.config.ts`.
