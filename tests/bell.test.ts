import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bellAt, bellCalendar } from '../shared/bell.ts';

test('Dusk Bell is at 08:00 and 20:00 UTC across daylight saving days and ends in ten minutes', () => {
  for (const day of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01']) {
    for (const hour of ['08', '20']) {
      const start = Date.parse(day + 'T' + hour + ':00:00Z');
      assert.deepEqual(bellAt(start), { start, next: start + 12 * 3_600_000, active: true });
      assert.equal(bellAt(start - 1).next, start);
      assert.equal(bellAt(start + 599999).active, true);
      assert.equal(bellAt(start + 600000).active, false);
    }
  }
  assert.match(bellCalendar(Date.parse('2026-03-29T20:00:00Z')), /DTSTART:20260329T200000Z\r\nDTEND:20260329T201000Z/);
});
