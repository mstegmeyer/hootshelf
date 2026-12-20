# Hootshelf mobile app: React Native with offline use

## Context

The phone app (`apps/mobile`), for iPhone and Android, is a React Native (Expo) app that keeps the whole library on the phone, readable and searchable offline, and queues a few kinds of changes until the server is reachable. It replaced a web view around the web interface, which had no native navigation or gestures, loaded slowly and did nothing without the server.

## The idea that explains the design

The server publishes a **versioned copy of its library data**. The phone keeps that copy in SQLite and **every screen reads only from it**, online or not. Changes that may happen offline go into a **queue** that is sent before each refresh. Everything else calls the API directly and is unavailable offline.

Rejected: running the server's own query code on the phone. It ties the app to the server's internal tables, so any server update would break phones that have not updated yet.

## Decided by you

- Offline: the full library is readable and searchable. Queued changes: reading status, progress, finishing a book, undoing a finish, lending, returning. All else needs the server.
- Marking a book as finished ("Finished" on a Reading card, or "Read" on the book's page) shows a snackbar above the tab bar and the mini player for six seconds (until dismissed while a screen reader is on): "Marked “…” as read", with "Undo" where the status from before can come back (`undoFinish` in `packages/core`, shared with the web): a book that was wanted or being read gets that status back, one with no status loses the read-through the finish made, an abandoned one offers no Undo. While the finish still waits to be sent, Undo forgets it, so nothing reaches the server. Once it was sent, Undo is queued as a reopen like any change, offline too; only clearing a read-through the finish made after it was sent needs the server, as "Clear status" does, and says so when the server cannot be reached.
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
- E-books can be kept on the device: "Download" on a file's row on the book's page (in its menu for a file that does not open here), over any network, with progress and Cancel; and after each refresh the file of every book you are reading downloads by itself, on Wi-Fi only unless "Download on mobile data" is on (off by default). The Downloads screen in the avatar menu lists them with their sizes and total and removes one or all. Cancelling a download or removing one (also one still arriving) keeps the automatic pass from fetching that book again while it is being read; "Download" by hand brings it back. Signing out removes them. Downloads run under the system's care (a background URLSession on iOS, WorkManager with a progress notification on Android), so they go on while the app is in the background or after the system ended it; one waiting for Wi-Fi waits there, and the next launch takes up what is still running or finished meanwhile.
- Positions in e-books are kept per person and file on the server; the latest wins, silently, by the server's clock: a phone whose clock is off moves its saves by the difference it sees in the server's answers. They travel by their own endpoint, outside the queue and its "Not sent" list; a phone fetches only what changed since it last asked, and forgets the positions of files its copy no longer has.
- On iPhone, iPad and Android, EPUBs open in the app's own reader (Readium): full screen over the tabs; swipe or tap the left or right edge to turn, tap the middle for the controls; two pages side by side from 660 points of width (from 960 on Android, where Readium's stylesheet makes two columns only from that width). The controls hold back, title, contents with the current chapter, search (hits with chapter, page and context) and "Aa" (text size; line spacing and margins; light, sepia, dark or automatic; the book's own typeface, Literata or the system's), kept on the device for all books. A scrubber shows chapter, page and percentage. The footer shows the pages left in the chapter and the page of the library's page count, or a percentage where the book has none; after a jump, "Back to page N" leads back until the next page turn. Selecting text shows the system's menu: Look Up on iOS; copy, share, web search and apps such as Translate on Android. Copy-protected EPUBs do not open. Android was checked on emulators only, at a phone's and a tablet's size.
- On iPhone and iPad, PDFs open in the same reader, our own view around PDFKit: one page at a time sliding sideways, two side by side from 660 points with the first page alone, pinch zoom, text selection with Look Up. The same controls without "Aa": contents from the PDF's outline (no contents button without one), search with page numbers, scrubber and footer by the PDF's own pages. The pages keep their colours; the area around them follows the reader's theme. Pages logged from a PDF are scaled to the library's page count; a book without one gets the PDF's page count with its first logged page. Password-protected or unreadable PDFs do not open. "Read", "Continue" and automatic downloads include PDFs. On Android the PDF opens in the same reader on Readium's own PDF view: one page at a time sliding sideways, with the contents from the outline, the scrubber and footer, but no search (the search sheet says the book cannot be searched).
- The reader opens at the person's latest position in that file, from any device, and sends it when it closes. An open reader never jumps when another position arrives. A replaced file whose saved place is gone opens at the same fraction.
- Each file row on the book's page (EPUBs, PDFs, audiobooks) has one button beside its "…", saying what a tap does: "Download" while the file is not on the device (disabled offline, with the usual hint), "Cancel" while it downloads, and "Read" (or "Continue" on a book being read) or "Listen" once it is here. The row's icon, a phone for an e-book and headphones for an audiobook, shows where the file stands: a cloud while it is not on the device, a ring filling while it downloads, a check once it is here. The file's menu then offers "Remove download"; a file that does not open here keeps "Download" in its menu.
- A book's page leads with its header: cover, title, authors, series, facts and the first three lines of the description, with "See more" opening it at full width (at large text sizes the teaser is below the cover instead). Right under it, one card holds the files, the audiobook first, each with its button ("Listen" or "Read", "Continue" once under way, primary for an e-book only without an audiobook) and its "…". The button downloads a file not on the device and then opens it in one tap, disabled while the download runs, with "Cancel" beside it, and offline for a file not here. Then "Reading progress" and "Household reading", then Copies, only when the book has one, and under it what is missing ("Add a copy" and an "Add e-book" button; the phone cannot add an audiobook, so that is left out), then Details. A finished book's "Reading progress" has five stars to tap (tapping the chosen one clears the rating) and "Add a note" or "Edit note", which opens a sheet; both go out offline as one `review` change, and "Household reading" shows each member's stars and the first line of their note.
- Opening an e-book you are not reading asks once: "Start reading" or "Just looking"; after a finished read-through "Read again" (a new read-through, from the beginning), after an abandoned one "Pick up again", each beside "Just looking". "Just looking" keeps the position, logs nothing and is remembered on that device for the book until its reading status changes; the reader's "…" keeps "Start reading" (or "Read again", "Pick up again").
- While you are reading a book, turning pages in the reader logs your progress by itself: one entry per day, raised to the furthest page reached that day, only above the highest page already logged for that read-through; going back logs nothing. The page is the place in the book times the library's page count; a PDF gives the book its own page count, an EPUB without one logs nothing. A move of more than three screens that was not a page turn (a link to an endnote) logs nothing and offers "Back to page N".
- On the last page of a book you are reading, the reader offers "Finish book", which opens the finish sheet; finishing closes the reader.
- A book in a series shows "Book 2 of Harry Potter" (or "Part of Harry Potter" without a number) under its authors, as on the web; tapping it opens the Library with that series's books by number. The Library's filter sheet has "Series" when at least one series has books; under a series its sorts start with "Number in the series", chosen until another is, and "Recently added" sorts by date added. The Library's search also finds books by their series's name. Setting a book's series stays on the web.

## Behaviour I assumed (say if any should differ)

1. Offline, actions that need the server are shown disabled with a short hint, not hidden.
2. Unsent changes carry a "waiting to send" mark where they show.
3. Progress logged offline is still attached to its read-through if that was finished or abandoned elsewhere meanwhile (the server refuses this today).
4. Returning a loan that was already returned elsewhere on another date counts as done; the server's date stays.
5. A status change or finish made on outdated information (the book's reading state changed elsewhere since the last refresh) is refused and lands in "Not sent".
6. An expired session keeps the phone's data; the same person signing in continues. Someone else signing in gets the sign-out warning and wipe. The "To add" list is wiped with the rest and lives on that phone only.
7. The language follows the phone's setting; no in-app switch.
8. Light and dark appearance, following the device (the web's dark colours); no choice of its own in the app.
9. Thumbnails of all covers download on Wi-Fi only (estimated 50 to 100 MB for 3,000 books); full-size covers load when viewed.
10. Native controls replace drawn ones: system tab bar with four tabs and "+" in the Library's navigation bar (the board has a centre button), large titles, header search, system sheets, system font for interface text with Literata for titles.
11. Sign-in as on the `AppConnect` board (address, email, password in the app); a server that has no admin yet sends the person to its web page to create one, because an app that creates accounts must also let people delete them (App Store Review Guideline 5.1.1(v)).
12. The avatar's menu lists what the badge stands for: offline with the time of the last refresh, the number of changes waiting, the changes the server keeps failing on, the "Not sent" list, and "update the app" or "update the server" when the two share no sync format. Refused or failing changes and a format mismatch use an attention colour; offline and waiting changes a neutral one.
13. Connecting takes two steps: the address is checked first, and the email and password fields appear once the server is found. There is no "Read the setup guide" link.
14. Signing out always asks for confirmation, because it removes the copy from the phone, and names the unsent changes if there are any.
15. After an expired session the sign-in screen says so in one line.
16. Navigation bar buttons keep the system's colour.
17. A queued change that depends on a refused one is refused too, and each is discarded separately in "Not sent". A change the server fails on with an error that may pass (5xx, 408, 429, or a 403 from something in front of the server) waits and is tried again after half a minute, doubling up to half an hour; the changes after it wait behind it, but refreshing still brings the server's data. After three failures in a row it shows in "Not sent" under "Not getting through", where discarding it refuses what builds on it. A demo account's 403 is a refusal like any other. A change the server refused keeps its "waiting to send" mark until a refresh brings the server's data in its place.
18. Android follows its own conventions where iOS follows its own: a Material tab bar, the app's own buttons in the navigation bar, a centred dialog for choice menus and the system's date dialog.
19. Android cannot limit plain HTTP to local addresses, so its manifest allows it and the app's own address check is the only gate.
20. On Android, "Open with…" in an e-book's menu hands the file to another app, and closing the Library's search clears the query.
21. Phones stay upright; iPads, Android tablets and unfolded foldables (a smallest width of 600dp or more) rotate.
22. Folding, unfolding or resizing the window with a book open keeps that book open: the book beside the list becomes a page of its own and back.
23. With no book chosen, the right side says so. Each tab remembers its chosen book until the app closes.
24. Beside a list, the book's "Edit" sits in a row above the book and scrolls with it. "Household reading" follows "Reading progress", on the left in two columns, with the copies, files and details on the right.
25. Every other screen and every sheet keeps its content in a centred column of at most 640 points.
26. The tab bar stays where the system puts it: at the top on iPad, at the bottom on Android tablets.
27. A book's automatic file is the one read last among those that open on the device, else its EPUB if not copy-protected, else its PDF.
28. Removing the download of a book you are reading keeps it off the device until the book is no longer being read; downloading it by hand brings it back.
29. A downloaded file whose size on the server changes (also when a metadata edit rewrote the EPUB) is fetched again by the automatic pass, whether it came by hand or by itself; the old copy stays until the new one is complete. A downloaded file that leaves the library is deleted from the device.
30. The mobile-data switch belongs to the device and goes back to off when signing out.
31. Downloaded e-books are kept out of iCloud and Android backups.
32. An e-book row's actions are in one "…" menu: download or remove the download, share (iOS) or open with (Android), and delete the file from the library.
33. The reader slides up as a full-screen sheet and closes with its back button, or with VoiceOver's two-finger escape; there is no swipe to close it. On Android the system's back closes it, and a sheet over it first.
34. A page turn hides the controls; a jump from the scrubber keeps them; choosing a chapter or a search hit closes the sheet and hides them. While a screen reader is on, nothing hides them.
35. With two pages, the footer shows the range of visible pages ("212–213 of 480"); with one, the first.
36. "Pages left in chapter" counts the page being read ("1 page left" on the chapter's last page) and, in the last chapter, runs to the book's last page. Contents entries that point inside a chapter file show no page; in the part of a chapter before such an entry the footer shows only the page.
37. "Back to page N" leads to where reading was before the first of several jumps in a row; it appears when the jump arrives, not when it is asked for, and a jump that goes nowhere leaves none. Using it leaves no way back.
38. A search runs when Return is pressed; the search and its hits stay until the reader closes.
39. Text size runs from 80 % to 200 % in steps of 10 % and applies when the slider is let go. Line spacing is as in the book, wider or widest; margins are narrow, as in the book or wide. The reader starts light, at 100 %, in the book's own typeface, line spacing and margins, and returns to that when signing out. A change of text size, typeface, line spacing or margins keeps the place: the reader goes back to where the page began, by its share of the file, so in a chapter with pictures the text can be a few lines off.
40. "Automatic" follows the device's appearance when the reader opens and when the app comes back to the front. The reader's controls are drawn on the system's glass, with a plain translucent fallback where there is none. On Android also when the quick settings close.
41. On the Reading tab, "Continue" is the card's only main action. "Update progress" is there only for a book with no file that opens on the device; otherwise progress is entered by hand on the book's page.
42. "Read" or "Continue" on a file not on the device downloads it as a download by hand, so it stays after the book is finished; the reader opens when it is complete if that page is still in front. While it downloads, "Read" or "Continue" stays in place, disabled, with "Cancel" beside it. An update of a file that is already on the device runs without a progress display and shows no "Cancel"; "Read" works meanwhile and the copy stays readable.
43. Contents leave out entries without a title.
44. "Read" and "Continue" are offered for EPUBs, PDFs and audiobooks on both platforms; Android has no search in a PDF.
45. Only page turns log progress: a jump by contents, search or scrubber logs nothing until the next page turn there.
46. An abandoned book is not read "again" from the beginning: the reader offers "Pick up again", which continues that read-through at the saved place, as the Reading tab does, keeping its start date and progress.
47. The day's entry that page turns raise is that day's highest one, also when it was entered by hand or on another device.
48. Progress logged in the reader is sent when the reader closes, when the app goes to the background and with every refresh; offline it waits as one change per book and day (a failed send can leave a second), listed among the waiting changes.
49. An automatic entry the server refuses, for any reason, is dropped silently and never shows under "Not sent".
50. Against a server from before this version, the day's entry keeps the page it had when it was first sent that day; the rest counts with the next day's entry.
51. A PDF's footer, contents, search hits and scrubber count its pages from its first page, not by the page labels printed in it (such as roman numerals for front matter).
52. Double tap does not zoom a PDF; pinch does. While a page is zoomed in, a tap anywhere shows or hides the controls instead of turning.
53. A zoomed PDF page returns to its fitted size when the page turns.
54. A contents entry of a PDF without a destination of its own leads to the first page below it; one that leads nowhere is left out.
55. A search hit in a PDF is not marked on the page it opens, as in an EPUB.
56. Following a link inside a PDF is a jump: "Back to page N" leads back, and no progress is logged until the next page turn.
57. On Android the reader hides the status bar with its controls, as on iPhone, and leaves the navigation bar (gesture handle or buttons) in place, so the footer never moves.
58. On Android the page's margins begin beyond the status and navigation bars, whether these are shown or not.
59. On Android a swipe from the screen's left or right edge is the system's back gesture: it closes the reader instead of turning.
60. "System" in "Aa" is the device's own typeface: San Francisco on iOS, Roboto on Android.
61. Android offers no margins in "Aa" and keeps the book's own: Readium's Kotlin navigator loses the reading place when a book opens with other page margins.
62. A book's series line replaces the Library's search, filters and sort with that series, as the web's link does, and leads to the Library tab from the other tabs. The chosen series shows as a chip, which clears it; the filter sheet lists only series with books.

Above the books is a chip for each of place, genre, status and format: it opens that filter's list, and once set it shows the value and clears it. Every list shows only values that have books, with their number under the other filters, and a filter that could not narrow the list has no chip. The sort-and-filter sheet has a row for each filter, series among them.
63. A file row's button says what it does with the file ("Listen", "Read" or "Continue") and downloads it first when needed, in one tap, as the Reading tab's "Continue" does; there are no separate shortcuts on the book page. The "…" menu downloads it without opening it. Where the file stands shows as a badge on the row's icon instead of a line of text; only the percentage while it downloads stays in words.

## Stack

- Expo SDK 58 (React Native 0.88, React 19.3), Expo Router with the system tab bar and native stack. Built locally with Xcode and with Gradle; the `ios/` and `android/` folders are generated and not committed.
- Local data: expo-sqlite with Drizzle, same version as the server. Own queue; TanStack DB is still a release candidate.
- Online-only calls: Hono's typed client inside TanStack Query, as `apps/web/src/lib/api.ts` does, with a bearer token from the keychain and no cookies. No Better Auth Expo plugin needed.
- Plain StyleSheet with the tokens of `apps/web/src/styles.css` (NativeWind for Tailwind 4 is not production-ready).
- expo-camera for scanning, expo-image and expo-file-system for covers, FlashList for the grid, i18next with the locale files shared with the web in `packages/locales`.
- Tests: Vitest on Node for the data module, with parity tests against the real server.

## Server side

1. **`features/sync/`, `POST /api/v1/sync/pull`.** The phone sends the content hash it holds per table; the server returns only the tables that differ, all read at one moment, compressed. An explicit column list decides what leaves the server; emails, roles, password hashes and sessions never do. A test walks `db/schema.ts` and fails when a table or column is neither exported nor explicitly excluded, so a future feature cannot silently fall out of sync. Hashes instead of a change log because deletes, cascades and the re-insert of ISBNs on every book edit happen where service code cannot see them. Cost: a changed table is resent whole; split `book` into buckets if that becomes too much.
2. **`GET /api/v1/instance` has `syncFormats`.** Sync format 3 was the compatibility line for 1.0 (dropping `book_identifier.label`, exporting `book.sources` as an array and `book.sortAs`); format 4 adds `reading.rating` and `reading.note`; format 5 adds the `series` table and `book.seriesId` and `book.seriesPosition`. App and server work together only on a format both know. On a mismatch the app stays readable, keeps queuing, sends nothing, and says which side to update.
3. **Replay-safe reading and loan writes** (`features/reading`, `features/loans`): optional ids made by the phone and "what the phone last saw" conditions. A repeated request succeeds; an outdated one gets 409 `reading_changed`. All optional, so the web is unaffected. A progress entry sent with `automatic` is raised, never lowered, when its id is sent again, and changes nothing unless its page is above every page of its read-through and no entry of it is dated later.
4. **90-day sessions** in `auth.ts`.

## App layout (`apps/mobile`)

- `src/data/`: no Expo imports, so it runs in Node tests. Local tables, importer, read queries (library list with search, filters and sorts; reading lists; loans; statistics; the derived values of the books, reading and statistics services), queue, optimistic apply, refresh loop.
- `src/app/`: routes. `src/features/<feature>/`: components, as in the web app.
- `src/features/downloads/`: e-book files on the device. `modules/`: local Expo modules, linked by Expo's autolinking.
- Address rules in `src/data/server-address.ts` with tests; the matching plain-HTTP exceptions in `app.config.ts`.
- `src/features/reader/`: the e-book reader; only `engine.tsx` touches Readium. `src/features/reader/viewport.ts`: the visible range on Android, from what the patched wrapper reports. `src/data/pages.ts`: page numbers, chapters and pages left. `patches/`: changes to npm packages, made with `pnpm patch`.
- `src/data/auto-progress.ts`: when the reader's progress may raise the day's entry. `src/data/reader-question.ts`: the reader's start question and the remembered "Just looking" answers.
- `modules/pdf-reader`: the PDF view (Swift, PDFKit), used only through `src/features/reader/pdf-engine.tsx`. `src/data/pdf-pages.ts`: a PDF's locators, fractions, visible ranges and contents.
