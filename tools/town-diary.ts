// Player text stays JSON data. No shell, templates, workflow expressions or prompts consume it.
import { readFileSync } from 'node:fs';
export const plain = (value: unknown): string => String(value ?? '').replace(/[^\p{L}\p{N} '?-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,80);
type Town = { rim?: {id:string;by:string}[]; bands?: {logs:{id:string;by:string}[]}[]; things?: {id:string;by:string;thing:{name:string;kind:string}}[]; islands?: {id:string;by:string;isle:{name:string}}[]; makers?: Record<string,string> };
export function summary(before: Town, after: Town): string {
  const logs = (t: Town) => [...(t.rim ?? []), ...(t.bands ?? []).flatMap(b => b.logs)];
  const old = new Set([...logs(before),...(before.things ?? []),...(before.islands ?? [])].map(p => p.id));
  const rows = [...logs(after).map(p => ({...p,what:'log'})), ...(after.things ?? []).map(p => ({...p,what:`${p.thing.kind}: ${plain(p.thing.name)}`})), ...(after.islands ?? []).map(p => ({...p,what:`island: ${plain(p.isle.name)}`}))];
  const added = rows.filter(p => !old.has(p.id));
  const current = new Set(rows.map(p=>p.id)), removed = [...old].filter(id=>!current.has(id)).length;
  return `Town diary\n\n${logs(after).length} logs, ${(after.things ?? []).filter(p=>p.thing.kind !== 'hat').length} things, ${(after.things ?? []).filter(p=>p.thing.kind === 'hat').length} hats, ${(after.islands ?? []).length} public islands. ${removed} pieces no longer in the public file.\n\n${added.length ? added.slice(0,100).map(p => `- ${plain(p.what)} by ${plain(after.makers?.[p.by] ?? 'a builder')}`).join('\n') : 'No new pieces.'}\n`;
}
async function run() {
  const address = new URL(process.env.TOWN_ADDRESS!); if (address.protocol !== 'https:') throw new Error('TOWN_ADDRESS must use https');
  const response = await fetch(new URL('/town.json',address),{signal:AbortSignal.timeout(60_000)});
  if (!response.ok) throw new Error(`Town answered ${response.status}`);
  let text = ''; const reader = response.body!.getReader(); let bytes = 0; const decoder = new TextDecoder();
  for (;;) { const {done,value} = await reader.read(); if (done) break; bytes += value.length; if(bytes > 20_000_000) { await reader.cancel(); throw new Error('Town file too large'); } text += decoder.decode(value,{stream:true}); } text += decoder.decode();
  const town = JSON.parse(text); if (town.v !== 1 || town.town !== 'Nearly' || !Array.isArray(town.rim) || !Array.isArray(town.things)) throw new Error('Not a town');
  let before = {}; try { before = JSON.parse(readFileSync('world/town.json','utf8')); } catch { /* first diary */ }
  const token = process.env.GH_TOKEN!, repo = process.env.GITHUB_REPOSITORY!, branch = 'town-diary';
  const api = async (path: string, method = 'GET', body?: unknown) => {
    const r = await fetch(`https://api.github.com/repos/${repo}${path ? `/${path}` : ''}`, {method,headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})});
    if (!r.ok) throw new Error(`GitHub ${r.status} at ${path}`); return r.json() as Promise<any>;
  };
  const meta = await api(''), base = await api(`git/ref/heads/${meta.default_branch}`);
  // Ignore the export timestamp when deciding whether yesterday changed.
  const {written: _a,...a} = town, {written: _b,...b} = before as Record<string,unknown>;
  if (JSON.stringify(a) === JSON.stringify(b)) { console.log('The town is the same.'); return; }
  const parent = await api(`git/commits/${base.object.sha}`);
  const blob = await api('git/blobs','POST',{content:text,encoding:'utf-8'});
  const tree = await api('git/trees','POST',{base_tree:parent.tree.sha,tree:[{path:'world/town.json',mode:'100644',type:'blob',sha:blob.sha}]});
  const commit = await api('git/commits','POST',{message:'Keep the town diary',tree:tree.sha,parents:[base.object.sha]});
  const refs = await api('git/matching-refs/heads/town-diary');
  if(refs.some((r:any)=>r.ref === 'refs/heads/town-diary')) await api(`git/refs/heads/${branch}`,'PATCH',{sha:commit.sha,force:true});
  else await api('git/refs','POST',{ref:`refs/heads/${branch}`,sha:commit.sha});
  const prs = await api(`pulls?state=open&head=${repo.split('/')[0]}:${branch}`);
  const body = summary(before,town);
  if(prs.length) await api(`pulls/${prs[0].number}`,'PATCH',{title:'Town diary',body});
  else await api('pulls','POST',{title:'Town diary',head:branch,base:meta.default_branch,body});
}
if (process.argv[1]?.endsWith('town-diary.ts')) await run();
