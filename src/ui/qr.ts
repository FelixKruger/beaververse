// QR Code Model 2, byte mode, level L. The two layouts cover ordinary and long town links.
interface Layout { version: number; lengths: number[]; check: number; align: number[] }
const layouts: Layout[] = [
  { version: 6, lengths: [68, 68], check: 18, align: [6, 34] },
  { version: 10, lengths: [68, 68, 69, 69], check: 18, align: [6, 28, 50] },
];

function times(a: number, b: number): number {
  let result = 0;
  for (; b; b >>>= 1) {
    if (b & 1) result ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
  }
  return result;
}

function correction(bytes: number[], count: number): number[] {
  let generator = [1], root = 1;
  for (let i = 0; i < count; i++) {
    const next = [...generator, 0];
    generator.forEach((c, j) => { next[j + 1] = next[j + 1]! ^ times(c, root); });
    generator = next; root = times(root, 2);
  }
  const rest = [...bytes, ...Array<number>(count).fill(0)];
  for (let i = 0; i < bytes.length; i++) {
    const head = rest[i]!;
    generator.forEach((c, j) => { rest[i + j] = rest[i + j]! ^ times(c, head); });
  }
  return rest.slice(bytes.length);
}

function words(bytes: Uint8Array, layout: Layout): number[] {
  const capacity = layout.lengths.reduce((a, b) => a + b), bits: number[] = [];
  const add = (n: number, width: number) => { for (let i = width - 1; i >= 0; i--) bits.push((n >>> i) & 1); };
  add(4, 4); add(bytes.length, layout.version < 10 ? 8 : 16);
  for (const b of bytes) add(b, 8);
  add(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const padded: number[] = [];
  for (let i = 0; i < bits.length; i += 8) padded.push(bits.slice(i, i + 8).reduce((a, bit) => a * 2 + bit));
  for (let i = 0; padded.length < capacity; i++) padded.push(i % 2 ? 17 : 236);
  let at = 0;
  const data = layout.lengths.map(n => { const block = padded.slice(at, at + n); at += n; return block; });
  const check = data.map(b => correction(b, layout.check));
  const stream: number[] = [];
  for (const blocks of [data, check]) for (let i = 0; i < Math.max(...blocks.map(b => b.length)); i++) {
    for (const b of blocks) if (i < b.length) stream.push(b[i]!);
  }
  return stream;
}

export function qr(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const layout = layouts.find(q => bytes.length <= q.lengths.reduce((a, b) => a + b) - (q.version < 10 ? 2 : 3));
  if (!layout) return null;
  const size = 17 + 4 * layout.version, grid = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  const put = (x: number, y: number, b: boolean) => { if (x >= 0 && x < size && y >= 0 && y < size) grid[y]![x] = b; };
  const stamp = (x: number, y: number, radius: number, value: (r: number) => boolean) => {
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) put(x + dx, y + dy, value(Math.max(Math.abs(dx), Math.abs(dy))));
  };
  for (let i = 0; i < size; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) stamp(x, y, 4, d => d !== 2 && d !== 4);
  for (const x of layout.align) for (const y of layout.align) {
    if ((x === 6 && (y === 6 || y === size - 7)) || (y === 6 && x === size - 7)) continue;
    stamp(x, y, 2, d => d !== 1);
  }

  // Format information, level L and mask 0, with its fixed BCH parity.
  const format = 0x77c4, bit = (n: number, i: number) => ((n >>> i) & 1) !== 0;
  for (let i = 0; i <= 5; i++) put(8, i, bit(format, i));
  put(8, 7, bit(format, 6)); put(8, 8, bit(format, 7)); put(7, 8, bit(format, 8));
  for (let i = 9; i < 15; i++) put(14 - i, 8, bit(format, i));
  for (let i = 0; i < 8; i++) put(size - 1 - i, 8, bit(format, i));
  for (let i = 8; i < 15; i++) put(8, size - 15 + i, bit(format, i));
  put(8, size - 8, true);

  if (layout.version >= 7) {
    // For version 10, the version information is 001010 followed by its 12 parity bits.
    const version = 0xa4d3;
    for (let i = 0; i < 18; i++) {
      const x = size - 11 + i % 3, y = Math.floor(i / 3);
      put(x, y, bit(version, i)); put(y, x, bit(version, i));
    }
  }

  const data = words(bytes, layout);
  let index = 0;
  for (let x = size - 1, up = true; x > 0; x -= 2, up = !up) {
    if (x === 6) x--;
    for (let step = 0; step < size; step++) {
      const y = up ? size - 1 - step : step;
      for (const col of [x, x - 1]) if (grid[y]![col] === null) {
        const b = bit(data[index >>> 3] ?? 0, 7 - (index & 7));
        put(col, y, b !== ((col + y) % 2 === 0)); index++;
      }
    }
  }
  return grid as boolean[][];
}
