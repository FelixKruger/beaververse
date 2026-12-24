// Small rows, atomic snapshots. Facts commit before Room can answer "Kept".
import type { Fact, Store, World } from '../shared/room.ts';
export interface SQL { exec(query: string, ...bindings: (string | number)[]): Iterable<Record<string, unknown>> }
export interface Storage { sql: SQL; transactionSync<T>(run: () => T): T }
export function cloudStore(storage: Storage, seed?: unknown): Store {
  const { sql } = storage;
  sql.exec('CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, body TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS picture (part INTEGER PRIMARY KEY, seq INTEGER NOT NULL, body TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS private (key TEXT PRIMARY KEY, body TEXT NOT NULL)');
  function put(key: string, value: string | null): void {
    sql.exec("UPDATE private SET body = printf('%*s', length(CAST(body AS BLOB)), '') WHERE key = ?", key);
    if (value === null) { sql.exec("UPDATE private SET key = printf('%*s', length(key), '') WHERE key = ?", key); sql.exec("DELETE FROM private WHERE key LIKE ' %'"); }
    else sql.exec('INSERT INTO private VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET body=excluded.body', key, value);
  }
  return {
    seed, roomy: true,
    privateGet(key) { return String([...sql.exec('SELECT body FROM private WHERE key = ?', key)][0]?.body ?? '') || null; },
    privateSet(key, value) { storage.transactionSync(() => put(key, value)); },
    privateBatch(rows) { storage.transactionSync(() => { for (const [key, value] of rows) put(key, value); }); },
    erase(world, owner) {
      storage.transactionSync(() => {
        // Equal-byte overwrites scrub freed payload cells too. DELETE alone leaves private text on SQLite free pages.
        sql.exec("UPDATE events SET body = printf('%*s', length(CAST(body AS BLOB)), '')");
        sql.exec("UPDATE picture SET body = printf('%*s', length(CAST(body AS BLOB)), '')");
        for (const row of ['notes', 'light', 'quest']) sql.exec("UPDATE private SET body = printf('%*s', length(CAST(body AS BLOB)), '') WHERE key = ?", `${row}:${owner}`);
        sql.exec('DELETE FROM events'); sql.exec('DELETE FROM picture'); for (const row of ['notes', 'light', 'quest']) sql.exec("UPDATE private SET key = printf('%*s', length(key) + ?, '') WHERE key = ?", ['notes', 'light', 'quest'].indexOf(row), `${row}:${owner}`); sql.exec("DELETE FROM private WHERE key LIKE ' %'");
        const body = JSON.stringify(world);
        for (let at = 0, part = 0; at < body.length; part++) { let end = Math.min(body.length, at + 128_000); const c = body.charCodeAt(end - 1); if (end < body.length && c >= 0xd800 && c <= 0xdbff) end--; sql.exec('INSERT INTO picture VALUES (?,0,?)', part, body.slice(at, end)); at = end; }
      });
    },
    load() {
      const parts = [...sql.exec('SELECT seq, body FROM picture ORDER BY part')];
      const seq = Number(parts[0]?.seq ?? 0);
      return { base: parts.length ? JSON.parse(parts.map(p => p.body).join('')) as World : null,
        facts: [...sql.exec('SELECT body FROM events WHERE seq > ? ORDER BY seq', seq)].map(r => JSON.parse(String(r.body)) as Fact) };
    },
    append(fact) { sql.exec('INSERT INTO events(body) VALUES (?)', JSON.stringify(fact)); },
    others() { return []; }, // This object is the only writer.
    snapshot(world) {
      const body = JSON.stringify(world);
      storage.transactionSync(() => {
        const seq = Number([...sql.exec('SELECT coalesce(max(seq),0) AS seq FROM events')][0]!.seq);
        const before = Number([...sql.exec('SELECT coalesce(max(seq),0) AS seq FROM picture')][0]!.seq);
        // The picture holds every island as it is now, so the heavy steps that led there may go, wiped first. The small facts stay for good,
        // and so does the newest row, whatever its size: without it the next fact would be given a number the picture already covers.
        sql.exec("UPDATE events SET body = printf('%*s', length(CAST(body AS BLOB)), '') WHERE seq > ? AND seq < ? AND length(body) > 4000", before, seq);
        sql.exec("DELETE FROM events WHERE seq > ? AND seq < ? AND body LIKE ' %'", before, seq);
        sql.exec("UPDATE picture SET body = printf('%*s', length(CAST(body AS BLOB)), '')");
        sql.exec('DELETE FROM picture');
        // 128k UTF-16 units is at most 512k UTF-8 bytes, comfortably below 2 MB.
        for (let at = 0, part = 0; at < body.length; part++) {
          let end = Math.min(body.length, at + 128_000);
          // Keep valid surrogate pairs together across SQL strings.
          const last = body.charCodeAt(end - 1);
          if (end < body.length && last >= 0xd800 && last <= 0xdbff) end--;
          sql.exec('INSERT INTO picture(part,seq,body) VALUES (?,?,?)', part, seq, body.slice(at, end));
          at = end;
        }
      });
    }
  };
}
