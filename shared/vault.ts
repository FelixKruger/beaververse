// A deliberately small ZIP writer/reader: stored UTF-8 Markdown entries only. No paths or compression bombs.
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
const crc = (b: Uint8Array) => { let n = 0xffffffff; for (const c of b) { n ^= c; for (let j = 0; j < 8; j++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0); } return (n ^ 0xffffffff) >>> 0; };
export interface VaultFile { name: string; text: string }
const safe = (name: string) => name.length <= 180 && /^[^/\\:\x00-\x1f]+\.md$/i.test(name) && !name.startsWith('.') && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name);
export function vaultZip(files: VaultFile[]): Uint8Array {
  if (files.length > 300) throw new Error('Too many notes.');
  const chunks: Uint8Array[] = [], central: Uint8Array[] = []; let offset = 0;
  for (const { name, text } of files) {
    if (!safe(name) || text.length > 8000) throw new Error('Use plain Markdown file names.');
    const filename = enc.encode(name), body = enc.encode(text), sum = crc(body), header = new Uint8Array(30 + filename.length), h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(14, sum, true); h.setUint32(18, body.length, true); h.setUint32(22, body.length, true); h.setUint16(26, filename.length, true); header.set(filename, 30);
    const c = new Uint8Array(46 + filename.length), v = new DataView(c.buffer); v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x800, true); v.setUint32(16, sum, true); v.setUint32(20, body.length, true); v.setUint32(24, body.length, true); v.setUint16(28, filename.length, true); v.setUint32(42, offset, true); c.set(filename, 46); central.push(c); chunks.push(header, body); offset += header.length + body.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0), end = new Uint8Array(22), e = new DataView(end.buffer); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true); chunks.push(...central, end);
  const out = new Uint8Array(offset + size + 22); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; } return out;
}
export function readVaultZip(b: Uint8Array): VaultFile[] {
  if (b.length > 600_000) throw new Error('That folder is too large.');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), files: VaultFile[] = []; let at = 0, total = 0;
  while (at + 4 <= b.length && v.getUint32(at, true) === 0x04034b50) {
    if (at + 30 > b.length || v.getUint16(at + 8, true) !== 0 || (v.getUint16(at + 6, true) & ~0x800)) throw new Error('Choose a folder of plain Markdown files.');
    const size = v.getUint32(at + 18, true), length = v.getUint16(at + 26, true), extra = v.getUint16(at + 28, true), start = at + 30 + length + extra, end = start + size;
    if (end > b.length || size !== v.getUint32(at + 22, true) || size > 32_000 || files.length >= 300 || (total += size) > 400_000) throw new Error('That folder is too large.');
    const name = dec.decode(b.subarray(at + 30, at + 30 + length)), body = b.subarray(start, end), text = dec.decode(body);
    if (!safe(name) || text.length > 8000 || files.some(f => f.name.toLowerCase() === name.toLowerCase()) || crc(body) !== v.getUint32(at + 14, true)) throw new Error('That file name or note is unreadable.');
    files.push({ name, text }); at = end;
  }
  if (at + 4 > b.length || ![0x02014b50, 0x06054b50].includes(v.getUint32(at, true))) throw new Error('That is not a Markdown zip.');
  return files;
}
