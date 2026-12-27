// The page at /bring: what the game's "Bring your AI" screen says, for somebody who is not in the game. tools/build.ts writes it out as plain HTML,
// readable without any script. The facts about each AI come from shared/ais.ts, so there is only one place to correct them.
import { AIS, CHECKED, filled } from '../../shared/ais.ts';
import type { Ai, AiStep } from '../../shared/ais.ts';
import { PAGE_CSS } from '../../shared/page.ts';
import { pictureMarkup } from '../ui/agent-pictures.ts';
import { BRING, SITE as W } from '../ui/agent-words.ts';

/** The town this repository runs. Any other town puts its own address in when the page opens. */
export const TOWN = 'https://nearly.palm-oxygen.workers.dev';
const REPO = 'https://github.com/FelixKruger/beaververse';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const glint = (hue: number) => `<svg class="glint" viewBox="-14 -12 28 24" aria-hidden="true"><circle r="10" fill="hsl(${hue} 90% 62%)" opacity=".3"/><path d="M-3-1C-10-9-13-5-9-1-7 1-4 1-3 1ZM3-1C10-9 13-5 9-1 7 1 4 1 3 1Z" fill="hsl(${hue} 55% 42%)"/><path d="M0-4C2.6-3 3 3 0 8-3 3-2.6-3 0-4Z" fill="#ffb347" stroke="#4a2d1d" stroke-width=".9"/></svg>`;
const copier = (text: string, label: string) => `<pre data-fill="${esc(text)}">${esc(filled(text, TOWN))}</pre><button class="peg" type="button" data-copy="${esc(text)}">${esc(label)}</button>`;
const step = (s: AiStep, name: string) => `<li>${esc(s.say)}${s.see ? `<div class="pictures">${s.see.map((p) => pictureMarkup(p, name)).join('')}</div>` : ''}${s.copy ? copier(s.copy, s.button!) : s.to ? `<a class="peg" data-to="${esc(s.to)}" href="${esc(filled(s.to, TOWN))}">${esc(s.button!)}</a>` : ''}</li>`;
const card = (a: Ai) => `<details class="ai" id="${a.id}"><summary>${glint(a.hue)}<span><b>${esc(a.name)}</b><small>${esc(a.needs)}</small></span></summary><div class="in">${a.phone === 'yes' ? '' : `<p class="small dim">${esc(a.kind === 'code' ? BRING.codesOnComputer(a.name) : a.phone === 'no' ? BRING.needsComputer(a.name) : a.phoneSays!)}</p>`}<ol>${a.steps.map((s) => step(s, a.name)).join('')}</ol><p class="small"><b>${W.then}</b> ${esc(a.talk)}</p><p class="small dim">${W.stuck} ${esc(a.stuck)} <a href="${esc(a.source)}">${W.source}</a></p></div></details>`;
const list = (items: readonly string[]) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

export function bringPage(): string {
  const day = new Date(`${CHECKED}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${W.title}</title>
<meta name="description" content="${esc(W.lead)}">
<meta name="theme-color" content="#2a1f16">
<meta property="og:type" content="website"><meta property="og:title" content="${W.title}"><meta property="og:description" content="${esc(W.lead)}"><meta property="og:image" content="card.jpg">
<link rel="icon" href="./favicon.svg" type="image/svg+xml"><link rel="alternate" type="text/plain" href="./llms.txt" title="For AIs">
<style>${PAGE_CSS}
main{width:min(44rem,100%);margin:0 auto;padding:max(1rem,env(safe-area-inset-top)) .8rem 3rem;display:grid;gap:1rem}main>*{min-width:0}
.hero{position:relative;color:#fff3d6;padding:0 .5rem;display:grid;gap:.8rem}.hero img{width:100%;height:auto;aspect-ratio:2/1;object-fit:cover;object-position:50% 38%;display:block;clip-path:polygon(0 3%,3% 0,97% 0,100% 3%,100% 97%,97% 100%,3% 100%,0 97%)}.hero h1{font-size:clamp(2rem,8vw,3rem)}.hero .lead{color:#f0dfb8}
.sheet{padding:1.4rem clamp(1.1rem,5vw,2rem) 1.6rem;display:grid;gap:.9rem}.sheet>*{min-width:0}
ul,ol{padding-left:1.25rem;display:grid;gap:.45rem}ol{gap:1.1rem;padding-left:1.5rem}ol>li{padding-left:.3rem}ol>li::marker{font-weight:700;color:#2f3a80}
.two{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(16rem,100%),1fr))}
.ai{background:#dcc494;clip-path:polygon(0 6px,6px 0,calc(100% - 6px) 0,100% 6px,100% calc(100% - 6px),calc(100% - 6px) 100%,6px 100%,0 calc(100% - 6px))}.ai summary{display:grid;grid-template-columns:2.6rem 1fr auto;gap:.8rem;align-items:center;padding:.75rem 1rem .8rem;cursor:pointer;list-style:none;min-height:3.6rem}.ai summary::-webkit-details-marker{display:none}.ai summary::after{content:"+";font-size:1.5rem;line-height:1;color:#5b4433}.ai[open] summary::after{content:"–"}.ai summary b{display:block;font:600 1.25rem/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}.ai summary small{color:#5b4433;font-size:.95rem;line-height:1.3;display:block}.ai .in{padding:.2rem 1rem 1.1rem;display:grid;gap:.9rem}
.glint{width:2.6rem;height:2.3rem}.pictures{display:flex;gap:.6rem;margin:.6rem 0 .1rem}.see{flex:1 1 0;min-width:0;max-width:11.5rem;height:auto}
pre{margin:.6rem 0 0;padding:.65rem .75rem;background:#fbf1da;font:400 .84rem/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}li>.peg{margin-top:.6rem}
.six{display:grid;gap:.8rem;padding:1.3rem clamp(1.1rem,5vw,2rem) 1.5rem}.letters{display:flex;gap:.35rem;max-width:20rem}.letters span{flex:1;background:#ecdab4;color:#24150e;text-align:center;font-size:1.7rem;font-weight:600;padding:.25rem 0 .35rem}
nav{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center}nav span{color:#f0dfb8}
</style>
</head>
<body>
<main>
<header class="hero"><img src="./card.jpg" width="1200" height="630" alt="${esc(W.picture)}"><h1>${W.head}</h1><p class="lead">${esc(W.lead)}</p><nav><a class="peg" href="./">${W.walkIn}</a><span>${W.free}</span></nav></header>
<section class="sheet"><h2>${W.how}</h2><ol><li>${W.how1}</li><li>${W.how2}</li><li>${W.how3}</li></ol></section>
<section class="sheet" id="which"><h2>${BRING.which}</h2><p class="dim">${W.start}</p>${AIS.filter((a) => a.kind === 'chat').map(card).join('')}<h3>${W.coders}</h3>${AIS.filter((a) => a.kind === 'code').map(card).join('')}
<details class="ai" id="other"><summary>${glint(200)}<span><b>${BRING.other}</b><small>${W.otherMore}</small></span></summary><div class="in"><p>${BRING.otherAddress}</p>${copier('{mcp}', BRING.copyAddress)}<p class="small">${W.otherSix}</p></div></details>
<p class="small dim">${W.checked(day)} <a href="${REPO}/blob/main/shared/ais.ts">${W.correct}</a></p></section>
<section class="cloth six"><h2>${W.letters}</h2><p>${W.lettersMore}</p><div class="letters" aria-hidden="true"><span>B</span><span>A</span><span>D</span><span>G</span><span>E</span><span>R</span></div></section>
<section class="sheet"><h2>${W.may}</h2><div class="two"><div><h3>${W.yes}</h3>${list(W.can)}</div><div><h3>${W.no}</h3>${list(W.cannot)}</div></div></section>
<section class="sheet" id="none"><h2>${W.none}</h2><p>${W.noneMore}</p></section>
<section class="sheet" id="add"><h2>${W.add}</h2><h3>${W.addGame}</h3><p>${W.addGameMore}</p><h3>${W.addAi}</h3><p>${W.addAiMore}</p><h3>${W.addFile}</h3><p>${W.addFileMore} <a href="${REPO}/blob/main/AGENTS.md">${W.addFileHow}</a></p></section>
<section class="sheet"><p class="small dim">${W.forAis} <a href="./llms.txt">llms.txt</a>. ${W.source2} <a href="${REPO}">GitHub</a>.</p></section>
</main>
<script type="module" src="./bring.js"></script>
</body>
</html>
`;
}
