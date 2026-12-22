const HOUR = 3_600_000;
export const BELL_WINDOW = 10 * 60_000;
const BETWEEN = 12 * HOUR;
const FIRST = 8 * HOUR;

/** 08:00 and 20:00 UTC, including the days local clocks move. */
export function bellAt(now: number): { start: number; next: number; active: boolean } {
  const start = Math.floor((now - FIRST) / BETWEEN) * BETWEEN + FIRST;
  return { start, next: start + BETWEEN, active: now - start < BELL_WINDOW };
}

const stamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:]/g, '').replace('.000', '');
export function bellCalendar(next: number): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nearly//Dusk Bell//EN', 'BEGIN:VEVENT',
    'UID:' + stamp(next) + '@nearly-dusk-bell', 'DTSTAMP:' + stamp(next), 'DTSTART:' + stamp(next),
    'DTEND:' + stamp(next + BELL_WINDOW), 'SUMMARY:Dusk Bell in Nearly', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
