import { afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("database migration", () => {
  let dir: string | undefined;

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("upgrades a database from before view limits and encryption", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "carbonate-migrate-"));
    const file = path.join(dir, "old.db");

    // The original schema, with one burn-after-read and one normal paste.
    const old = new DatabaseSync(file);
    old.exec(`
      CREATE TABLE pastes (
        id TEXT PRIMARY KEY, title TEXT, content TEXT NOT NULL, language TEXT,
        created_at INTEGER NOT NULL, expires_at INTEGER,
        burn_after_read INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO pastes VALUES ('OLDB-URN1', NULL, 'burn', 'plaintext', ${Date.now()}, NULL, 1);
      INSERT INTO pastes VALUES ('OLDN-ORM1', NULL, 'keep', 'plaintext', ${Date.now()}, NULL, 0);
    `);
    old.close();

    vi.stubEnv("CARBONATE_DB_PATH", file);
    vi.resetModules();
    const db = await import("@/lib/db");

    expect(db.peekPaste("OLDB-URN1")?.maxViews).toBe(1);
    expect(db.peekPaste("OLDN-ORM1")?.maxViews).toBeNull();
    expect(db.consumeView("OLDB-URN1")?.content).toBe("burn");
    expect(db.peekPaste("OLDB-URN1")).toBeNull();

    globalThis.__carbonateDb?.close();
  });
});
