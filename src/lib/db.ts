import { DatabaseSync } from "node:sqlite";
import { createHash, timingSafeEqual } from "node:crypto";
import path from "node:path";
import fs from "node:fs";

// Overridable so tests can point this at an isolated in-memory database
// (CARBONATE_DB_PATH=":memory:") instead of the real data file.
const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "carbonate.db");
const DB_PATH = process.env.CARBONATE_DB_PATH || DEFAULT_DB_PATH;

if (DB_PATH !== ":memory:") {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Reuse a single connection across hot-reloads in dev.
declare global {
  var __carbonateDb: DatabaseSync | undefined;
}

/**
 * Columns added after the first release. Existing databases get them via
 * ALTER TABLE on startup, so an old data/carbonate.db keeps working.
 */
const ADDED_COLUMNS: Record<string, string> = {
  max_views: "INTEGER",
  views: "INTEGER NOT NULL DEFAULT 0",
  encrypted: "INTEGER NOT NULL DEFAULT 0",
  void_hash: "TEXT",
};

function migrate(db: DatabaseSync) {
  const existing = new Set(
    (db.prepare(`PRAGMA table_info(pastes)`).all() as { name: string }[]).map(
      (c) => c.name
    )
  );
  for (const [name, type] of Object.entries(ADDED_COLUMNS)) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE pastes ADD COLUMN ${name} ${type}`);
    }
  }
  // Burn-after-read predates view limits: it's simply a limit of one read.
  db.exec(
    `UPDATE pastes SET max_views = 1 WHERE burn_after_read = 1 AND max_views IS NULL`
  );
}

function getDb(): DatabaseSync {
  if (!global.__carbonateDb) {
    const db = new DatabaseSync(DB_PATH);
    db.exec(`
      CREATE TABLE IF NOT EXISTS pastes (
        id TEXT PRIMARY KEY,
        title TEXT,
        content TEXT NOT NULL,
        language TEXT,
        created_at INTEGER NOT NULL,
        expires_at INTEGER,
        burn_after_read INTEGER NOT NULL DEFAULT 0
      )
    `);
    migrate(db);
    global.__carbonateDb = db;
  }
  return global.__carbonateDb;
}

export interface Paste {
  id: string;
  /** Always null for encrypted pastes: the title is inside the ciphertext. */
  title: string | null;
  /** The ciphertext blob for encrypted pastes. */
  content: string;
  /** Always null for encrypted pastes: the language is inside the ciphertext. */
  language: string | null;
  createdAt: number;
  expiresAt: number | null;
  /** null means unlimited reads. 1 is burn-after-read. */
  maxViews: number | null;
  /** Reads used so far (only counted for view-limited pastes). */
  views: number;
  encrypted: boolean;
}

export function viewsLeft(paste: Paste): number | null {
  return paste.maxViews === null ? null : paste.maxViews - paste.views;
}

export type ExpiryOption = "never" | "1h" | "1d" | "1w" | "1m";

export function expiryToMs(option: ExpiryOption): number | null {
  const HOUR = 60 * 60 * 1000;
  switch (option) {
    case "1h":
      return HOUR;
    case "1d":
      return 24 * HOUR;
    case "1w":
      return 7 * 24 * HOUR;
    case "1m":
      return 30 * 24 * HOUR;
    case "never":
    default:
      return null;
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Opportunistic cleanup — no cron needed for a small self-hosted instance. */
function purgeExpired() {
  const db = getDb();
  db.prepare(`DELETE FROM pastes WHERE expires_at IS NOT NULL AND expires_at < ?`).run(
    Date.now()
  );
}

export function createPaste(input: {
  id: string;
  title: string | null;
  content: string;
  language: string | null;
  expiresIn: ExpiryOption;
  maxViews: number | null;
  encrypted?: boolean;
  /** Stored only as a SHA-256 hash. */
  voidToken?: string;
}): Paste {
  const db = getDb();
  purgeExpired();
  const createdAt = Date.now();
  const ms = expiryToMs(input.expiresIn);
  const expiresAt = ms ? createdAt + ms : null;
  const encrypted = input.encrypted ?? false;

  db.prepare(
    `INSERT INTO pastes (id, title, content, language, created_at, expires_at,
                         burn_after_read, max_views, views, encrypted, void_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    input.id,
    input.title,
    input.content,
    input.language,
    createdAt,
    expiresAt,
    input.maxViews === 1 ? 1 : 0,
    input.maxViews,
    encrypted ? 1 : 0,
    input.voidToken ? hashToken(input.voidToken) : null
  );

  return {
    id: input.id,
    title: input.title,
    content: input.content,
    language: input.language,
    createdAt,
    expiresAt,
    maxViews: input.maxViews,
    views: 0,
    encrypted,
  };
}

type Row = {
  id: string;
  title: string | null;
  content: string;
  language: string | null;
  created_at: number;
  expires_at: number | null;
  max_views: number | null;
  views: number;
  encrypted: number;
  void_hash: string | null;
};

function rowToPaste(row: Row): Paste {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    language: row.language,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    maxViews: row.max_views,
    views: row.views,
    encrypted: !!row.encrypted,
  };
}

/** Fetches a row, deleting it (and returning undefined) if it has expired. */
function getLiveRow(id: string): Row | undefined {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM pastes WHERE id = ?`).get(id) as
    | Row
    | undefined;

  if (!row) return undefined;

  if (row.expires_at !== null && row.expires_at < Date.now()) {
    db.prepare(`DELETE FROM pastes WHERE id = ?`).run(id);
    return undefined;
  }

  return row;
}

/**
 * Reads a paste without using up a view. Use this for anything a plain GET
 * can trigger (page loads, link-preview bots, prefetches); only an explicit
 * user action should call consumeView.
 */
export function peekPaste(id: string): Paste | null {
  const row = getLiveRow(id);
  return row ? rowToPaste(row) : null;
}

/**
 * Reads a paste and, if it has a view limit, uses up one view. The view that
 * reaches the limit deletes the paste. The returned paste's `views` already
 * includes this read. Unlimited pastes are returned untouched.
 */
export function consumeView(id: string): Paste | null {
  const row = getLiveRow(id);
  if (!row) return null;
  if (row.max_views === null) return rowToPaste(row);

  const db = getDb();
  const views = row.views + 1;
  if (views >= row.max_views) {
    db.prepare(`DELETE FROM pastes WHERE id = ?`).run(id);
  } else {
    db.prepare(`UPDATE pastes SET views = ? WHERE id = ?`).run(views, id);
  }
  return rowToPaste({ ...row, views });
}

export type VoidResult = "voided" | "not_found" | "forbidden";

/** Deletes a paste early, if `token` is the void token it was created with. */
export function voidPaste(id: string, token: string): VoidResult {
  const row = getLiveRow(id);
  if (!row) return "not_found";
  if (!row.void_hash) return "forbidden";

  const expected = Buffer.from(row.void_hash, "hex");
  const actual = Buffer.from(hashToken(token), "hex");
  if (!timingSafeEqual(expected, actual)) return "forbidden";

  getDb().prepare(`DELETE FROM pastes WHERE id = ?`).run(id);
  return "voided";
}
