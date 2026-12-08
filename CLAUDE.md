# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Carbonate is a minimal, receipt-printer-themed pastebin built with Next.js 16 (App Router), React 19, TypeScript, and Tailwind CSS v4. Storage is SQLite through Node's built-in `node:sqlite`, so it needs **Node.js 22.5+**.

## Commands

```bash
npm run dev                          # dev server on :3000
npm run build && npm start           # production build and serve
npm test                             # Vitest, single run
npm run test:watch                   # Vitest watch mode
npx vitest run tests/db.test.ts      # run one test file
npx vitest run -t "rejects empty"    # run tests whose name matches
npm run lint                         # ESLint (flat config in eslint.config.mjs)
npx tsc --noEmit                     # fast type-check without a full build
```

CI runs lint, tests, then build.

## Architecture

- **Data layer (`src/lib/db.ts`)**: all database access goes through this module, so you can replace it with a hosted DB (Turso, Postgres) for serverless deploys without touching anything else. Keep it that way. The schema is a single `pastes` table, created lazily in `getDb()`. The DB path is `data/carbonate.db`, or `CARBONATE_DB_PATH` when set.
- **Schema migrations**: the table is created by `CREATE TABLE IF NOT EXISTS`, and later columns are added by `migrate()` in `db.ts` via `ADDED_COLUMNS`, so old `data/carbonate.db` files keep working. Add new columns there, never only in the `CREATE TABLE`. `tests/migration.test.ts` covers an old-schema file.
- **Expiry and read limits**: no cron job handles these. `createPaste` deletes expired rows opportunistically, and both read functions delete a paste they find expired. A paste with `max_views` set is "sealed" (burn-after-read is `max_views = 1`; the old `burn_after_read` column is legacy). `peekPaste` never uses a read. `consumeView` uses one and deletes the paste on the last. **A GET must never call `consumeView`**, because link-preview bots and prefetchers send GETs. The view page and raw route use `peekPaste`. For sealed pastes the page leaves the title and content out of its HTML and renders `BurnReveal`, whose button calls the `revealPaste` server action (`src/app/p/[id]/actions.ts`, a POST). That action is the only caller of `consumeView`. The raw route answers 403 for sealed and encrypted pastes.
- **End-to-end encryption** (`src/lib/e2e.ts`): the browser encrypts `{title, language}` + content, and the key travels only in the URL `#fragment`. The server stores a `v1.<iv>.<ciphertext>` blob with `encrypted = 1` and null title/language, and must never try to read it. Decryption and highlighting happen in the browser (`OpenedSlip`, `src/lib/highlightClient.ts`, which loads `highlight.js/lib/common`). Anything that needs the full URL (Copy link, the printed QR code) must read `window.location` in the browser.
- **Voiding**: create returns a void token, stored server-side only as a SHA-256 hash. The web form keeps the token in `localStorage` (`src/lib/voidTokens.ts`) to show `VoidButton`. `DELETE /api/pastes/[id]` takes it as `Authorization: Bearer` or `X-Void-Token`.
- **Singletons on `globalThis`**: the DB connection (`__carbonateDb`) and the rate-limit map (`__carbonateRateLimit`) are cached on `global` so they survive dev hot-reloads. `tests/setup.ts` resets both to `undefined` before each test. With `CARBONATE_DB_PATH=":memory:"` (set in `vitest.config.mts`), that gives every test a fresh, empty database. If you add global state, reset it there as well.
- **Create flow**: `src/app/api/pastes/route.ts` takes JSON from `PasteForm` (returns `{id, url, voidToken}`), or any other content type as a raw body from the terminal, with options in the query string (returns the URL as text, plus `X-Paste-Id` and `X-Void-Token` headers). It applies the per-IP rate limit (`src/lib/rateLimit.ts`, in-memory). The client IP is taken from the *right* of `X-Forwarded-For`, counting back `CARBONATE_TRUSTED_PROXY_HOPS` entries (default 1), because clients can write anything on the left, checks the size cap, quietly replaces an invalid language with `plaintext` and an invalid expiry with `1w`, and rejects an invalid `maxViews` (1–100) with a 400.
- **Shared constants**: `MAX_CONTENT_BYTES` (and `MAX_ENCRYPTED_CHARS`, the ciphertext cap derived from it) in `src/lib/constants.ts` is read from `NEXT_PUBLIC_MAX_CONTENT_BYTES`, so it's baked in at build time. The client byte counter and the server check therefore always agree.
- **IDs**: `src/lib/id.ts` generates `XXXX-XXXX` IDs from an alphabet that leaves out lookalike characters (0/O, 1/I). Tests assert this format.
- **Syntax highlighting**: highlight.js runs server-side only (`src/lib/highlight.ts`), in the view page and the reveal action. `PasteBody` renders the result for both. Supported languages are listed in `src/lib/languages.ts`, and the API validates against that list, so a new language goes there.
- **Generated images**: the favicon, Apple icon and OG/Twitter images are rendered with `next/og` on the `nodejs` runtime. `src/lib/ogFont.ts` reads the Space Mono `.woff` files straight from `node_modules/@fontsource`. `NEXT_PUBLIC_SITE_URL` sets the absolute URL used for share images.

- **Printing**: `@media print` rules at the bottom of `globals.css` lay a slip out as an 80mm thermal receipt (`--receipt-width`). Mark screen-only UI with Tailwind's `print:hidden`. `ReceiptQr` is print-only.

## Conventions

- Theming uses CSS variables in `src/app/globals.css` (`--paper`, `--ink`, `--ink-faint`, `--stamp-red`, `--carbon-blue`, `--font-mono`, `--font-stamp`). Tailwind classes reference them directly, as in `text-[var(--stamp-red)]`. Shared receipt chrome lives in `ReceiptShell` and `DottedRule`.
- User-facing copy keeps the receipt metaphor: pastes are "slips", creating one is "printing", and a missing paste is "VOID".
- API route tests import the handlers directly and call them with a `NextRequest` (see `tests/api-pastes.test.ts`). No server is running during tests.
- Fonts are self-hosted through Fontsource. Don't add calls to Google Fonts or other external fonts.
- Environment variables are documented in `.env.example` (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_MAX_CONTENT_BYTES`, `CARBONATE_RATE_LIMIT_WINDOW_MINUTES`, `CARBONATE_RATE_LIMIT_MAX_REQUESTS`, `CARBONATE_TRUSTED_PROXY_HOPS`).
