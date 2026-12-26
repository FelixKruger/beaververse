import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qr } from '../src/ui/qr.ts';

// Read the two standard QR layouts independently of the encoder's construction order.
function read(matrix: boolean[][]): string {
  const size = matrix.length, large = size === 57, centres = large ? [6, 28, 50] : [6, 34];
  const inFinder = (x: number, y: number) => x < 9 && y < 9 || x < 9 && y >= size - 8 || y < 9 && x >= size - 8;
  const inAlignment = (x: number, y: number) => centres.some(a => centres.some(b =>
    !inFinder(a, b) && Math.max(Math.abs(x - a), Math.abs(y - b)) < 3));
  const reserved = (x: number, y: number) => inFinder(x, y) || x === 6 || y === 6 || inAlignment(x, y) ||
    (large && (x < 6 && y >= size - 11 && y < size - 8 || y < 6 && x >= size - 11 && x < size - 8));
  const bits: number[] = [];
  for (let i = 0; i < size - 1; i += 2) {
    const right = size - 1 - i - (size - 1 - i <= 6 ? 1 : 0);
    if (right < 1) break;
    for (let j = 0; j < size; j++) {
      const y = i % 4 === 0 ? size - 1 - j : j;
      for (const x of [right, right - 1]) if (!reserved(x, y)) bits.push(Number(matrix[y]![x] !== ((x + y) % 2 === 0)));
    }
  }
  const bytes = Array.from({ length: large ? 346 : 172 }, (_, i) => Number.parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  const widths = large ? [68, 68, 69, 69] : [68, 68];
  let at = 0;
  const blocks = widths.map((): number[] => []);
  for (let col = 0; col < Math.max(...widths); col++) for (let i = 0; i < widths.length; i++) {
    if (col < widths[i]!) blocks[i]!.push(bytes[at++]!);
  }
  const payload = blocks.flat().map(n => n.toString(2).padStart(8, '0')).join('');
  for (let col = 0; col < 18; col++) for (const block of blocks) block.push(bytes[at++]!);

  // A valid transmitted block has zero remainder at each of the 18 field roots.
  const powers = [1];
  for (let i = 1; i < 255; i++) { const n = powers[i - 1]! * 2; powers.push(n > 255 ? n ^ 285 : n); }
  for (const block of blocks) for (let root = 0; root < 18; root++) {
    let result = 0;
    block.forEach((byte, i) => {
      if (byte) result ^= powers[(powers.indexOf(byte) + (block.length - 1 - i) * root) % 255]!;
    });
    assert.equal(result, 0);
  }

  assert.equal(payload.slice(0, 4), '0100');
  const begin = large ? 20 : 12, count = Number.parseInt(payload.slice(4, begin), 2);
  return new TextDecoder().decode(Uint8Array.from({ length: count }, (_, i) => Number.parseInt(payload.slice(begin + i * 8, begin + (i + 1) * 8), 2)));
}

test('a short and long invite decode and their QR error-correction blocks check', () => {
  const link = 'https://example.test/nearly/?meet=AMBERS';
  for (const text of [link, link + '&server=https://' + 'lake'.repeat(45) + '.test']) assert.equal(read(qr(text)!), text);
  assert.equal(qr('a'.repeat(272)), null);
});
