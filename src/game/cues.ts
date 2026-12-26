/** Things that must happen on a beat. */
export class Cues {
  private readonly list: { beat: number; run: () => void }[] = [];
  at(beat: number, run: () => void): void { this.list.push({ beat, run }); }
  tick(beat: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]!.beat <= beat) { const [c] = this.list.splice(i, 1); c!.run(); }
  }
  clear(): void { this.list.length = 0; }
}
