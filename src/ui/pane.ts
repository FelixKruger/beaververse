/** How big the page is. Asking the browser itself in the middle of a frame makes it lay the whole page out again, so it is asked once and after every change. */
export const pane = { w: 0, h: 0 };
const look = () => { pane.w = innerWidth; pane.h = innerHeight; };
if (typeof innerWidth === 'number') { look(); addEventListener('resize', look); }
