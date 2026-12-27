// Where the town is kept: one SQLite file, one table that only grows, and a snapshot so starting stays quick.
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Fact, Store, World } from '../shared/room.ts';

export interface SqliteStore extends Store { close(): void }

export function sqliteStore(file: string, seed?: unknown): SqliteStore {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA secure_delete = ON; CREATE TABLE IF NOT EXISTS private (key TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT;');
  // FULL: a commit does not return until the disk has it, so "Kept" survives the plug being pulled.
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, writer TEXT NOT NULL, body TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL, body TEXT NOT NULL) STRICT;`);
  const me = randomUUID();
  const add = db.prepare('INSERT INTO events (at, kind, writer, body) VALUES (?, ?, ?, ?)');
  const after = db.prepare('SELECT seq, body FROM events WHERE seq > ? AND writer <> ? ORDER BY seq');
  const last = db.prepare('SELECT coalesce(max(seq), 0) AS seq FROM events');
  const changes = db.prepare('PRAGMA data_version');
  const keep = db.prepare('INSERT INTO snapshot (id, seq, body) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET seq = excluded.seq, body = excluded.body');
  const writePrivate = db.prepare('INSERT INTO private VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET body=excluded.body');
  const deletePrivate = db.prepare('DELETE FROM private WHERE key = ?');
  const privateSet = (key: string, value: string | null) => { if (value === null) deletePrivate.run(key); else writePrivate.run(key, value); };
  let seen = 0, version = -1;
  const read = (rows: Record<string, unknown>[]): Fact[] => rows.map((r) => { seen = Math.max(seen, Number(r.seq)); return JSON.parse(String(r.body)) as Fact; });

  return {
    seed,
    privateGet(key) { return (db.prepare('SELECT body FROM private WHERE key = ?').get(key) as { body: string } | undefined)?.body ?? null; },
    privateSet,
    privateBatch(rows) {
      db.exec('BEGIN IMMEDIATE');
      try { for (const [key, value] of rows) privateSet(key, value); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    erase(world, owner) {
      db.exec('BEGIN IMMEDIATE');
      try { db.exec('DELETE FROM events; DELETE FROM snapshot;'); keep.run(0, JSON.stringify(world)); for (const row of ['notes', 'light', 'quest']) db.prepare('DELETE FROM private WHERE key = ?').run(`${row}:${owner}`); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
      seen = 0; db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);');
    },
    load() {
      const saved = db.prepare('SELECT seq, body FROM snapshot WHERE id = 1').get() as { seq: number; body: string } | undefined;
      seen = saved?.seq ?? 0;
      return { base: saved ? (JSON.parse(saved.body) as World) : null, facts: read(after.all(seen, '')) };
    },
    append(fact) { add.run(Math.round(fact.at), fact.k, me, JSON.stringify(fact)); },
    others() {
      // data_version moves only when another connection has written, which makes looking nearly free.
      const now = Number((changes.get() as { data_version: number }).data_version);
      if (now === version) return [];
      version = now;
      return read(after.all(seen, me));
    },
    snapshot(world) {
      db.exec('BEGIN IMMEDIATE');
      try {
        // Another program may have written since we last looked. Then this picture is already old, and the next one will do.
        if (!after.all(seen, me).length) keep.run(Number((last.get() as { seq: number }).seq), JSON.stringify(world));
      } finally { db.exec('COMMIT'); }
    },
    close() { db.close(); },
  };
}
