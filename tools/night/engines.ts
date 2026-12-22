// The two outside minds the night asks. Each question is one call from an empty folder, with every tool switched off:
// no files, no shell, no network, no plugins, no hooks. Text goes in, text comes out, and plain code reads it.
// Nothing here names a model. Each CLI uses whatever it is set to, or what --builder-model / --reviewer-model says.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

export interface Answer {
  ok: boolean;
  text: string;
  /** As the engine reports it. */
  model: string;
  tokens: { in: number; out: number } | null;
  /** A plan or rate limit. The whole night stops on the first one. */
  limit: boolean;
  trouble?: string;
  seconds: number;
}
export interface Question { system: string; text: string; pictures?: string[]; /** JSON schema for the answer, where the engine can hold itself to one. */ schema?: object; ms: number }
export interface Engine { name: string; /** Who trained it. Builder and reviewer must differ. */ family: string; ask(q: Question): Promise<Answer> }

const LIMIT = /usage limit|rate.?limit|limit (reached|exceeded)|hit your .*limit|too many requests|quota|out of credits|insufficient (credit|balance|funds)|resets? (at|in)\b|\b429\b|\b529\b|overloaded/i;

/** Keys in the environment are not handed on, so a CLI can only use the login it already has. */
const KEEP = ['PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'SYSTEMDRIVE', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'TEMP', 'TMP', 'TMPDIR', 'USER', 'USERNAME', 'LANG', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'XDG_CONFIG_HOME'];
const plainEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => KEEP.includes(k.toUpperCase())));

/** Find a command on PATH. npm's .cmd launchers mangle quotes, so read which program they start and start that. */
function find(name: string): { file: string; first: string[] } | null {
  for (const dir of (process.env.PATH ?? process.env.Path ?? '').split(delimiter).filter(Boolean)) {
    if (process.platform !== 'win32') { if (existsSync(join(dir, name))) return { file: join(dir, name), first: [] }; continue; }
    if (existsSync(join(dir, `${name}.exe`))) return { file: join(dir, `${name}.exe`), first: [] };
    const cmd = join(dir, `${name}.cmd`);
    if (!existsSync(cmd)) continue;
    const target = [...readFileSync(cmd, 'utf8').matchAll(/"%(?:~dp0|dp0%)\\?([^"]+\.(?:exe|js))"/g)].map((m) => resolve(dirname(cmd), m[1]!)).find((p) => !p.endsWith('node.exe') && existsSync(p));
    if (target) return target.endsWith('.js') ? { file: process.execPath, first: [target] } : { file: target, first: [] };
  }
  return null;
}

interface Ran { code: number | null; out: string; err: string; late: boolean; seconds: number }
function run(name: string, args: string[], input: string, cwd: string, ms: number): Promise<Ran> {
  const at = find(name), began = Date.now();
  if (!at) return Promise.resolve({ code: null, out: '', err: `There is no "${name}" command on this computer.`, late: false, seconds: 0 });
  return new Promise((ok) => {
    const child = spawn(at.file, [...at.first, ...args], { cwd, env: plainEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let out = '', err = '', late = false;
    const timer = setTimeout(() => {
      late = true;
      // The CLIs start helpers of their own, so stop the whole family.
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }); else try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ }
    }, ms);
    const done = (code: number | null) => { clearTimeout(timer); ok({ code, out, err, late, seconds: Math.round((Date.now() - began) / 100) / 10 }); };
    child.stdout.on('data', (d: Buffer) => { out += d; });
    child.stderr.on('data', (d: Buffer) => { err += d; });
    child.on('error', (e) => { err += e.message; done(null); });
    child.on('close', done);
    child.stdin.on('error', () => { /* it left before reading everything; the exit tells the rest */ });
    child.stdin.end(input);
  });
}

async function inEmptyFolder<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'nearly-night-'));
  try { return await work(dir); } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}

const failed = (r: Ran, what: string, model: string): Answer => {
  // This ends up in a public file, so it may not say where anybody's home folder is.
  const said = `${what} ${r.err}`.replaceAll(homedir(), '~').replace(/\s+/g, ' ').trim().slice(0, 400);
  return { ok: false, text: '', model, tokens: null, limit: LIMIT.test(said), trouble: r.late ? 'It took too long, so it was stopped.' : said || `It ended with code ${r.code} and said nothing.`, seconds: r.seconds };
};

/** Claude Code in print mode. `--tools ""` removes every tool and safe mode leaves out hooks, plugins, memory and MCP. */
export function claude(model?: string): Engine {
  return {
    name: 'Claude Code', family: 'anthropic',
    ask: (q) => inEmptyFolder(async (dir) => {
      const system = join(dir, 'system.txt');
      writeFileSync(system, q.system);
      const args = ['-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--settings', '{"disableAllHooks":true}', '--no-session-persistence', '--output-format', 'json', '--effort', 'medium', '--system-prompt-file', system, ...(model ? ['--model', model] : [])];
      const r = await run('claude', args, q.text, dir, q.ms);
      let said: Record<string, any> | undefined;
      try { const j = JSON.parse(r.out); said = Array.isArray(j) ? j.find((e) => e.type === 'result') : j; } catch { /* handled below */ }
      if (!said) return failed(r, r.out, model ?? 'unknown');
      const used = Object.entries((said.modelUsage ?? {}) as Record<string, { outputTokens?: number }>).sort((a, b) => (b[1].outputTokens ?? 0) - (a[1].outputTokens ?? 0)), u = said.usage ?? {};
      const name = used[0]?.[0] ?? model ?? 'unknown', tokens = { in: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), out: u.output_tokens ?? 0 };
      if (said.is_error || typeof said.result !== 'string' || !said.result) return { ...failed(r, String(said.result ?? said.subtype ?? ''), name), tokens };
      return { ok: true, text: said.result, model: name, tokens, limit: false, seconds: r.seconds };
    }),
  };
}

/** The model the owner of this computer chose for Codex. The rest of their settings stay out of the room. */
function codexDefault(): string | undefined {
  const at = join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'config.toml');
  if (!existsSync(at)) return undefined;
  return readFileSync(at, 'utf8').split(/^\s*\[/m)[0]!.match(/^\s*model\s*=\s*"([^"]+)"/m)?.[1];
}

/** Codex in a read-only sandbox with its shell and helpers off, so looking is all it can do. */
export function codex(model?: string): Engine {
  return {
    name: 'Codex', family: 'openai',
    ask: (q) => inEmptyFolder(async (dir) => {
      const asked = model ?? codexDefault(), answer = join(dir, 'answer.txt'), schema = join(dir, 'schema.json');
      if (q.schema) writeFileSync(schema, JSON.stringify(q.schema));
      const off = ['shell_tool', 'hooks', 'plugins', 'apps', 'memories', 'browser_use', 'computer_use', 'image_generation'].flatMap((f) => ['--disable', f]);
      const args = ['exec', '--strict-config', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-C', dir, ...off,
        '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'model_reasoning_effort="medium"', ...(process.platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : []),
        ...(asked ? ['-m', asked] : []), ...(q.schema ? ['--output-schema', schema] : []), '--json', '-o', answer, ...(q.pictures ?? []).map((p) => `--image=${p}`), '-'];
      const r = await run('codex', args, `${q.system}\n\n${q.text}`, dir, q.ms);
      const events = r.out.split('\n').flatMap((l) => { try { return [JSON.parse(l) as Record<string, any>]; } catch { return []; } });
      const u = events.findLast((e) => e.type === 'turn.completed')?.usage, trouble = events.filter((e) => e.type === 'error' || e.type === 'turn.failed').map((e) => e.message ?? e.error?.message ?? '').join(' ');
      const name = events.map((e) => e.model ?? e.item?.model).find(Boolean) ?? (asked ? `${asked} (asked for by name; Codex does not echo it)` : 'Codex default');
      const text = existsSync(answer) ? readFileSync(answer, 'utf8').trim() : '';
      // It exits 0 even when the service refused, so only a real answer counts.
      if (!text) return failed(r, trouble, name);
      return { ok: true, text, model: name, tokens: u ? { in: u.input_tokens ?? 0, out: u.output_tokens ?? 0 } : null, limit: false, seconds: r.seconds };
    }),
  };
}

/** The first JSON object in an answer, whatever was said around it. */
export function jsonIn(text: string): any {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (from < 0 || to < from) return null;
  try { return JSON.parse(text.slice(from, to + 1)); } catch { return null; }
}
