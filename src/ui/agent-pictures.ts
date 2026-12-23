// Small drawings of what somebody is about to see in another app, so they know it when they get there. Drawn from memory on purpose: the shape of a
// thing and the one word to press, never a copy of anybody's screen or mark. Plain markup, so the page at /bring can use them too.
import type { Picture } from '../../shared/ais.ts';

const INK = '#4a2d1d', LINE = '#c5a46c', PAPER = '#fbf1da';
const text = (x: number, y: number, s: string, size = 10, fill = INK, more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${more}>${s}</text>`;
/** The one thing to press, with a ring of light round it. */
const press = (x: number, y: number, w: number, s: string, h = 20) => `<rect x="${x - 3.5}" y="${y - 3.5}" width="${w + 7}" height="${h + 7}" rx="7" fill="#ffb347" opacity=".55"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${INK}"/>${text(x + w / 2, y + h / 2 + 3.8, s, 10.5, '#fbeed2', 'text-anchor="middle" font-weight="600"')}`;
const field = (x: number, y: number, w: number, s: string) => `<rect x="${x}" y="${y}" width="${w}" height="17" rx="3" fill="#fff" stroke="${LINE}"/>${text(x + 6, y + 12, s, 9.5)}`;
const line = (x: number, y: number, w: number) => `<path d="M${x} ${y}h${w}" stroke="${LINE}" stroke-width="3" stroke-linecap="round"/>`;
const light = (x: number, y: number, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><circle r="9" fill="#ffb347" opacity=".35"/><path d="M-3-1C-10-9-13-5-9-1-7 1-4 1-3 1ZM3-1C10-9 13-5 9-1 7 1 4 1 3 1Z" fill="#5964ac" opacity=".85"/><path d="M0-4C2.6-3 3 3 0 8-3 3-2.6-3 0-4Z" fill="#ffb347" stroke="${INK}" stroke-width=".9"/></g>`;
const face = (x: number, y: number) => `<g transform="translate(${x} ${y})"><circle cx="-9" cy="-9" r="4.4" fill="#7b5236"/><circle cx="9" cy="-9" r="4.4" fill="#7b5236"/><ellipse rx="12.5" ry="12" fill="#7b5236"/><ellipse cy="4" rx="9" ry="7" fill="#c59868"/><circle cx="-5" cy="-3" r="1.5" fill="#21160f"/><circle cx="5" cy="-3" r="1.5" fill="#21160f"/><ellipse cy="2" rx="3" ry="2.2" fill="#382317"/><path d="M-2.7 5h2.4v4h-2.4zM.3 5h2.4v4H.3z" fill="#f7edce"/></g>`;
const window_ = (inside: string) => `<rect x="1.5" y="1.5" width="157" height="93" rx="7" fill="${PAPER}" stroke="${LINE}" stroke-width="1.6"/><path d="M2 15h156" stroke="${LINE}"/><circle cx="10" cy="8.4" r="2" fill="${LINE}"/><circle cx="17" cy="8.4" r="2" fill="${LINE}"/><circle cx="24" cy="8.4" r="2" fill="${LINE}"/>${inside}`;

const PICTURES: Record<Picture, string> = {
  form: window_(`${field(12, 23, 136, 'Nearly')}${field(12, 45, 136, 'https://nearly…/mcp')}${press(96, 69, 52, 'Add', 18)}`),
  connect: window_(`${light(24, 46, 1.1)}${text(40, 49.5, 'Nearly', 12, INK, 'font-weight="600"')}${press(88, 36, 58, 'Connect')}${line(14, 74, 90)}${line(14, 83, 60)}`),
  letin: window_(`${face(30, 40)}${text(50, 37, 'NAME wants', 10)}${text(50, 49, 'to come in', 10)}${press(14, 65, 76, 'Let it in')}<rect x="99" y="65" width="46" height="20" rx="4" fill="#dcc494"/>${text(122, 78.6, 'No', 10, INK, 'text-anchor="middle"')}`),
  plus: window_(`<rect x="12" y="24" width="24" height="24" rx="5" fill="#ffb347" opacity=".6"/><path d="M24 30v12M18 36h12" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><path d="M40 36h8m-4-4 4 4-4 4" stroke="${INK}" stroke-width="1.8" fill="none"/><rect x="53" y="22" width="95" height="60" rx="5" fill="#fff" stroke="${LINE}"/>${line(62, 34, 50)}<rect x="56" y="42" width="89" height="18" rx="4" fill="#ffb347" opacity=".6"/>${text(62, 54.4, 'Add custom…', 10, INK, 'font-weight="600"')}${line(62, 72, 40)}`),
  paste: window_(`${text(12, 32, 'Custom apps', 10.5, INK, 'font-weight="600"')}${field(12, 40, 136, 'https://nearly…/mcp')}${press(96, 67, 52, 'Next', 18)}`),
  at: window_(`${line(14, 30, 74)}${line(14, 40, 50)}<rect x="12" y="58" width="136" height="24" rx="12" fill="#fff" stroke="${LINE}"/><rect x="19" y="62" width="50" height="16" rx="8" fill="#ffb347" opacity=".6"/>${text(24, 73.6, '@Nearly', 10.5, INK, 'font-weight="600"')}`),
  install: window_(`${light(30, 44, 1.5)}${text(52, 41, 'Nearly', 13, INK, 'font-weight="600"')}${line(53, 51, 60)}${press(52, 63, 60, 'Install')}`),
};
export const pictureMarkup = (what: Picture, name = 'Your AI'): string => `<svg viewBox="0 0 160 96" class="see" aria-hidden="true" font-family="Seravek,Candara,Calibri,'Noto Sans',Roboto,sans-serif">${PICTURES[what].replace('NAME', name)}</svg>`;
