// Read the private moderation list from a Node town database named by its operator.
import { DatabaseSync } from 'node:sqlite';
import { beaverReports } from '../shared/meet.ts';

const file = process.argv[2];
if (!file) throw new Error('Usage: node server/beaver-reports.ts path-to-town-database');
const db = new DatabaseSync(file, { readOnly: true });
try {
  const read = db.prepare('SELECT body FROM private WHERE key = ?');
  console.log(JSON.stringify(beaverReports({ privateGet: key => (read.get(key) as { body: string } | undefined)?.body ?? null }), null, 2));
} finally { db.close(); }
