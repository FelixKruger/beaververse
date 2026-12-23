// The look of the few pages that stand outside the game: the one where somebody lets an AI in, and /bring. Paper, wood and indigo cloth, like the glass in the town.
/** Bitten corners, in pairs of scoops, for anything with a background. */
const bitten = (r: number) => `clip-path:polygon(${[[0, 0, 1, 1], [100, 0, -1, 1], [100, 100, -1, -1], [0, 100, 1, -1]].map(([x, y, sx, sy], corner) => {
  const at = (dx: number, dy: number) => `calc(${x}% + ${dx * sx! * r}px) calc(${y}% + ${dy * sy! * r}px)`;
  const pts = [at(0, 1), at(0.36, 0.86), at(0.46, 0.46), at(0.86, 0.36), at(1, 0)];
  return (corner % 2 ? pts.reverse() : pts).join(',');
}).join(',')})`;

export const PAGE_CSS = `
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;min-height:100vh;background:#1d1712 radial-gradient(120% 60% at 50% 0,#4a3520 0,#2a1f16 45%,#17110d 100%) fixed;color:#24150e;font:400 1.0625rem/1.5 Seravek,"Gill Sans Nova",Candara,Ubuntu,Calibri,"Noto Sans",Roboto,sans-serif}
h1,h2,h3,.lead,.pair,.letters,.name{font-family:"Iowan Old Style","Palatino Linotype",Palatino,"URW Palladio L",P052,"Noto Serif",Georgia,serif}
h1,h2,h3,p,ul,ol{margin:0;padding:0}h1{font-size:clamp(1.7rem,6.4vw,2.2rem);line-height:1.12;font-weight:600;text-wrap:balance}h2{font-size:1.45rem;line-height:1.2;font-weight:600}h3{font-size:1.15rem;line-height:1.25;font-weight:600}
a{color:#2f3a80;text-underline-offset:.2em}
.sheet{background:#ecdab4;${bitten(18)}}
.lead{font-size:1.2rem;line-height:1.38;text-wrap:pretty}.dim{color:#5b4433}.small{font-size:.95rem;line-height:1.42}
.peg{display:inline-flex;align-items:center;justify-content:center;gap:.5em;min-height:3.1rem;padding:.6rem 1.5rem .7rem;border:0;font:600 1.125rem/1.15 Seravek,"Gill Sans Nova",Candara,Ubuntu,Calibri,"Noto Sans",Roboto,sans-serif;color:#fbeed2;background:#4a2d1d;box-shadow:inset 0 0 0 3px #e3bd84;text-decoration:none;cursor:pointer;touch-action:manipulation;${bitten(9)}}
.peg:hover{background:#5d3a26}.peg:active{transform:translateY(1px)}.peg:disabled{opacity:.45;cursor:default}
.slip{background:#dcc494;color:#24150e;box-shadow:none}.slip:hover{background:#e5d0a4}
.quiet{min-height:2.75rem;padding:.4rem .2rem;border:0;background:none;color:#5b4433;font:inherit;text-decoration:underline;text-underline-offset:.26em;cursor:pointer;text-align:left}
:focus-visible{outline:3px solid #2f3a80;outline-offset:3px}
.cloth{background:#2f3a80;color:#eef0ff;padding:1.1rem 1.2rem 1.2rem;${bitten(12)}}
.pair{text-align:center;font-size:1.75rem;line-height:1.2;font-weight:600}
[hidden]{display:none!important}
@media (prefers-reduced-motion:no-preference){.breath{animation:breath 1.6s ease-in-out infinite}@keyframes breath{50%{opacity:.35}}}
`;
