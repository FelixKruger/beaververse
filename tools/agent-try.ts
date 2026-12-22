// Join as a person's agent the way any agent would: plain web requests, nothing else.  node tools/agent-try.ts http://host CODE
const [base, code] = process.argv.slice(2) as [string, string];
const call = async (path: string, body?: unknown, key?: string) => { const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const t = await r.text(); try { const value=JSON.parse(t) as Record<string,unknown>; console.log(r.status,path,JSON.stringify(value,(name,v)=>['key','access_token','refresh_token'].includes(name)?'[private]':v).slice(0,700));return value; } catch {console.log(r.status,path,'Unreadable answer');return {};} };
const hi = await call('/a/hello', { code, name: 'Moth', form: { wings: 6, hue: 190, beat: 5 } }), key = String(hi.key ?? '');
export { call, key };
