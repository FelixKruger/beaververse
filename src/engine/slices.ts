// Slow work, a little at a time. Everything built while you play waits in one line here and shares one small allowance
// per picture, so two builders at once can never hold a frame up together.

/** Run the same builder on a bench synchronously, or share the main thread with loading input. */
export function finish<T>(steps: Generator<void, T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/**
 * What one picture may give away, in milliseconds: always `ms`, and more while picture and work together stay under `whole`.
 * Behind the gate, where a beaver leans on a log, that is plenty. Once somebody walks it is whatever is left before the next picture.
 */
export const allowance = { ms: 8, whole: 46 };
/** The gate is open. */
export const nowPlaying = (): void => { allowance.ms = 5; allowance.whole = 14; };

interface Work { steps: Iterator<void, unknown>; ok(value: unknown): void; no(error: unknown): void }
const line: Work[] = [];
let waiting = false;

/** After the next picture. A tab in the background gets no pictures, and still has to finish. */
function afterPicture(then: (begun: number) => void): void {
  let begun = 0;
  const go = () => { if (begun >= 0) { const at = begun; begun = -1; then(at); } };
  if (typeof requestAnimationFrame === 'undefined') { setTimeout(go, 0); return; }
  const late = setTimeout(go, 250);
  requestAnimationFrame((now) => { clearTimeout(late); if (begun >= 0) { begun = now; setTimeout(go, 0); } });
}

async function pump(begun: number): Promise<void> {
  const until = Math.max(performance.now() + allowance.ms, begun + allowance.whole);
  do {
    const work = line[0]!;
    try {
      const step = work.steps.next();
      if (!step.done) continue;
      line.splice(line.indexOf(work), 1);
      work.ok(step.value);
    } catch (error) { line.splice(line.indexOf(work), 1); work.no(error); }
    // Whoever waited for this goes on now, inside the same allowance.
    for (let i = 0; i < 4; i++) await null;
  } while (line.length && performance.now() < until);
  waiting = line.length > 0;
  if (waiting) afterPicture((at) => void pump(at));
}

/** Do these steps between pictures. `soon` goes to the front of the line. A step cannot be cut short, so yield often. */
export function sliced<T>(steps: Iterator<void, T>, soon = false): Promise<T> {
  return new Promise<T>((ok, no) => {
    line[soon ? 'unshift' : 'push']({ steps, ok: ok as (value: unknown) => void, no });
    if (!waiting) { waiting = true; afterPicture((at) => void pump(at)); }

  });
}

/** Wait for a turn, then do one small thing. */
export const inTurn = <T>(small: () => T, soon = false): Promise<T> => sliced({ next: () => ({ done: true as const, value: small() }) }, soon);
