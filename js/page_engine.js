/**
 * page_engine.js: draws the open page.
 *
 * A sheet is always PAGE_WIDTH logical pixels wide. Narrow screens scale the
 * whole sheet with a transform instead of reflowing it, so a sticker's x/y
 * keeps pointing at the same spot on the page. Phase 2 fills the block layer
 * with the 12-column grid, Phase 3 fills the sticker layer.
 */
import { UNTITLED, on, getActivePage } from './state.js';

export const PAGE_WIDTH = 816;

let desk;
let frame;
let sheet;
let emptyState;
let scale = 1;

/** Screen pixels per logical page pixel. Pointer deltas must be divided by this. */
export const getPageScale = () => scale;

export function mountPageEngine() {
  desk = document.getElementById('desk');
  frame = document.getElementById('sheet-frame');
  sheet = document.getElementById('sheet');
  emptyState = document.getElementById('empty-state');

  const observer = new ResizeObserver(fitSheet);
  observer.observe(desk);
  observer.observe(sheet);

  on('change', ({ live }) => { if (!live) renderPage(); });
  on('active', () => {
    renderPage();
    desk.scrollTo(0, 0);
  });
  renderPage();
}

function renderPage() {
  const page = getActivePage();
  frame.hidden = !page;
  emptyState.hidden = Boolean(page);
  if (!page) return;
  sheet.dataset.paper = page.paperStyle;
  sheet.setAttribute('aria-label', page.title || UNTITLED);
}

function fitSheet() {
  if (frame.hidden) return;
  const style = getComputedStyle(desk);
  const available = desk.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  scale = Math.min(1, available / PAGE_WIDTH);
  sheet.style.transform = scale === 1 ? '' : `scale(${scale})`;
  // Keep ruled lines one screen pixel thick, or they vanish on phones.
  sheet.style.setProperty('--rule-weight', `${1 / scale}px`);
  frame.style.width = `${PAGE_WIDTH * scale}px`;
  frame.style.height = `${sheet.offsetHeight * scale}px`;
}
