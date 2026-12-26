// Hands out the built game: only what is inside one folder, compressed once and remembered.
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
};
const SQUASH = new Set(['.html', '.js', '.css', '.json', '.map', '.txt', '.webmanifest', '.svg', '.wasm', '.glb', '.bin']);
const brotli = promisify(brotliCompress), zip = promisify(gzip);

interface Ready { tag: string; plain: Buffer; squashed: Map<string, Promise<Buffer>> }

export function fileServer(folder: string): (req: IncomingMessage, res: ServerResponse, path: string) => Promise<void> {
  const root = resolve(folder), ready = new Map<string, Ready>();

  /** The file a path means, or null for anything outside the folder, hidden, or not a file we know how to serve. */
  function find(path: string): string | null {
    let name: string;
    try { name = decodeURIComponent(path); } catch { return null; }
    if (/[\0\\:]/.test(name) || name.split('/').some((part) => part.startsWith('.'))) return null;
    const file = resolve(root, `.${name.endsWith('/') ? `${name}index.html` : name}`);
    return file.startsWith(root + sep) && TYPES[extname(file).toLowerCase()] ? file : null;
  }
  async function load(file: string): Promise<Ready | null> {
    const at = await stat(file).catch(() => null);
    if (!at?.isFile()) return null;
    const tag = `"${createHash('sha256').update(`${file} ${at.size} ${at.mtimeMs}`).digest('base64url').slice(0, 20)}"`, had = ready.get(file);
    if (had?.tag === tag) return had;
    const fresh: Ready = { tag, plain: await readFile(file), squashed: new Map() };
    ready.set(file, fresh);
    return fresh;
  }

  return async (req, res, path) => {
    const file = find(path), found = file && (await load(file));
    if (!file || !found) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('There is nothing here.\n'); return; }
    const kind = extname(file).toLowerCase(), accepts = String(req.headers['accept-encoding'] ?? ''), how = !SQUASH.has(kind) || found.plain.length < 800 ? '' : /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : '';
    const tag = how ? found.tag.replace(/"$/, `-${how}"`) : found.tag;
    // Files with a hash in their name never change. Everything else is asked about each time.
    const headers = { 'Content-Type': TYPES[kind]!, ETag: tag, 'Cache-Control': /[\\/]chunks[\\/].+-[A-Z0-9]{8}\.js$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache', ...(SQUASH.has(kind) ? { Vary: 'Accept-Encoding' } : {}) };
    if (req.headers['if-none-match']?.split(/,\s*/).includes(tag)) { res.writeHead(304, headers); res.end(); return; }
    let body = found.plain;
    if (how) {
      let work = found.squashed.get(how);
      if (!work) found.squashed.set(how, (work = how === 'br' ? brotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 8 } }) : zip(body, { level: 8 })));
      body = await work;
    }
    res.writeHead(200, { ...headers, 'Content-Length': body.length, ...(how ? { 'Content-Encoding': how } : {}) });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}
