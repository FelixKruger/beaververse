// Join as a person's agent the way any agent would: plain web requests, nothing else.  node tools/agent-try.ts http://host CODE
const [base, code] = process.argv.slice(2) as [string, string];
const call = async (path: string, body?: unknown, key?: string) => { const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const t = await r.text(); console.log(r.status, path, t.slice(0, 700)); try { return JSON.parse(t) as Record<string, unknown>; } catch { return {}; } };
const hi = await call('/a/hello', { code, name: 'Moth', form: { wings: 6, hue: 190, beat: 5 } }), key = String(hi.key ?? '');
export { call, key };
