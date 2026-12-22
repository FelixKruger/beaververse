// Run the same builder on a bench synchronously, or share the main thread with loading input.
export function finish<T>(steps: Generator<void, T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
export async function sliced<T>(steps: Generator<void, T>): Promise<T> {
  let start = performance.now(), step = steps.next();
  while (!step.done) {
    if(performance.now() - start > 6) {
      const scheduler = (globalThis as unknown as {scheduler?:{yield():Promise<void>}}).scheduler;
      if(scheduler) await scheduler.yield();
      else await new Promise<void>(ok => setTimeout(ok, 0));
      start = performance.now();
    }
    step = steps.next();
  }
  return step.value;
}
