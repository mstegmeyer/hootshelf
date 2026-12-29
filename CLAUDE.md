# Hootshelf

Household book library: Hono API, React SPA and React Native phone app in a pnpm monorepo. See `CONTRIBUTING.md` for setup.

`apps/server`, `apps/web`, `apps/mobile` and `e2e` each have a `CLAUDE.md` with the rules for that folder. It loads with the first file opened there; read it before planning a change there.

## Commands

Everything runs through pnpm, which also provides the pinned Node runtime (`pnpm exec node`).

- `pnpm dev` · `pnpm build` · `pnpm lint` (`pnpm format` to fix) · `pnpm typecheck` · `pnpm test` · `pnpm e2e`
- `pnpm db:generate` after a change to the database schema, `pnpm openapi:snapshot` after a change to the API: see `apps/server/CLAUDE.md`.
- `pnpm third-party` after a change to the dependencies, for the lists of licences: see `CONTRIBUTING.md`.

## Shared packages (`packages/`)

- A pure rule that more than one app needs (text folding, ISBNs, progress share, days, durations) lives in `packages/core` (`@hootshelf/core`) instead of being copied. It is plain TypeScript without Node, React or Expo imports, tested with Vitest in Node.
- A read query that the server and the phone both answer lives in `packages/queries` (`@hootshelf/queries`), so far the statistics and the library. It gets the database and a source, which is the caller's tables (`TableWith` in `src/tables.ts`) and what differs between the two; it imports only `drizzle-orm` and `@hootshelf/core`.
- Relative imports in both have explicit `.ts` extensions, because Node runs the sources directly in dev. The server's build bundles both: never list them in `external` of `apps/server/rolldown.config.ts`.

### Interface text (`packages/locales`)

- The web app and the phone app share their texts: one file per feature and language, `src/en/<feature>.ts` (the source, which declares its namespace type, see `users.ts`) and `src/<language>/<feature>.ts` for each other one (`satisfies Translation<"<feature>">`). A new or changed text goes into every language: German "du", French "vous", Spanish "tú", Italian "tu", Dutch "je". In French and Spanish, a space before `? ! : ; %` or inside « » is a no-break one. Never put a feature's strings in another feature's file.
- Add a new file to `src/web.ts` if the web app uses it. One that only the phone uses goes into `src/index.ts` and `mobileOnlyNamespaces` in `src/index.test.ts`, which fails when a file is missing.

## Wiki

User docs are in `wiki/`, published to the GitHub wiki when a version is tagged. Link pages as `Page-Name.md` and images as `images/<name>.webp`.

## Changelog and releases

- A pull request that changes something for the people who use Hootshelf adds one short line to the top version in `CHANGELOG.md`, or extends one that fits, and does the same in both "App stores" parts if they notice it in the phone apps. Those never name iPhone or Android: both stores get the same text, and Apple forbids naming other platforms. If that version is already released (`gh release list`), start a section for the next minor version.
- Never publish a release with only the generated list of pull requests: the GitHub release and both app stores take their texts from the changelog. See "Releases" in `CONTRIBUTING.md`.

## Commits

Small logical commits with imperative subject lines. No AI attribution of any kind (no `Co-Authored-By`, no "Generated with" line).
