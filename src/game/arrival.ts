// Progress is completed work, never elapsed time. A request is remembered until ready.
export class Arrival {
  progress = 0;
  ready = false;
  requested: 'ride' | 'quiet' | null = null;
  advance(value: number): number { return this.progress = Math.max(this.progress, Math.min(1, Math.max(0, value))); }
  request(way: 'ride' | 'quiet'): void { this.requested = way; }
  finish(): void { this.advance(1); this.ready = true; }
}
