/**
 * print.js: prepares the open page for paper. The look is in print.css.
 *
 * One journal page goes on one sheet of paper: a page longer than the paper is
 * scaled down, so blocks and stickers stay exactly where they are on screen.
 * Only a page too long to stay readable is split over several sheets.
 */
import { UNTITLED, getActivePage, getMode, setMode } from './state.js';
import { PAGE_WIDTH } from './page_engine.js';

/** Paper sizes in CSS pixels. print.css picks the one that matches the chosen paper. */
const PAPERS = { letter: [816, 1056], a4: [794, 1123], landscape: [1056, 794] };
const MIN_SCALE = 0.6; // 16px text comes out at about 7 points
const SPARE = 3; // rounding must never push a blank sheet out of the printer. Also in print.css

const isSafari = navigator.vendor.startsWith('Apple');

let restore = null;

export function mountPrint() {
  window.addEventListener('beforeprint', prepare);
  window.addEventListener('afterprint', () => {
    restore?.();
    restore = null;
  });
}

function prepare() {
  const page = getActivePage();
  if (!page || restore) return;
  const mode = getMode();
  const { title } = document;
  if (mode === 'layout') setMode('write'); // layout tools have no place on paper
  document.title = page.title || UNTITLED; // the name a browser suggests for a PDF
  restore = () => {
    document.title = title;
    setMode(mode);
  };

  const root = document.documentElement;
  const height = document.getElementById('sheet').offsetHeight;
  const isSplit = PAPERS.letter[1] / height < MIN_SCALE;
  root.classList.toggle('print-split', isSplit);
  root.classList.toggle('print-safari', isSafari);
  for (const [name, [paperWidth, paperHeight]] of Object.entries(PAPERS)) {
    const fit = Math.min(1, paperWidth / PAGE_WIDTH, (paperHeight - SPARE) / height);
    root.style.setProperty(`--fit-${name}`, fit.toFixed(4));
  }
  document.getElementById('print-paper').dataset.paper = page.paperStyle;
}
