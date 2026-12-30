/**
 * pen.js: the colour that ticks are made with, and how a tick is stored.
 *
 * A tick box holds `{ color: '#rrggbb' }`, `false`, or `true` for a tick in the
 * theme's own colour, which is what journals from before the pen have.
 */
import { getDoc, setPenColors } from './state.js';

export const PRESET_COLORS = [
  ['Red', '#e5484d'], ['Yellow', '#f7c92e'], ['Green', '#3fa35b'], ['Blue', '#2f6fde'], ['Purple', '#7d55c7'],
  ['Pastel pink', '#f7b6c8'], ['Pastel peach', '#fbcfa6'], ['Pastel mint', '#b4e2c4'], ['Pastel blue', '#b2d5f5'],
  ['Pastel lavender', '#d3c3f0'],
];

export const MAX_OWN_COLORS = 20;
const DEFAULT_COLOR = '#7d55c7';
const STORE = 'journal-pen'; // which colour is in hand is per device, not part of the journal

/** Colours go into styles, so accept nothing but a plain hex value. */
const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

let pen = DEFAULT_COLOR;
try {
  const stored = localStorage.getItem(STORE);
  if (isColor(stored)) pen = stored;
} catch { /* blocked storage only means the choice is not remembered */ }

export const getPen = () => pen;

export function setPen(color) {
  pen = color;
  try {
    localStorage.setItem(STORE, color);
  } catch { /* as above */ }
}

/** The colours the user added. They are part of the journal, so they are in its file too. */
export function ownColors() {
  const { penColors } = getDoc().meta;
  return Array.isArray(penColors) ? [...new Set(penColors.filter(isColor))].slice(0, MAX_OWN_COLORS) : [];
}

const isPreset = (color) => PRESET_COLORS.some(([, preset]) => preset === color);

/** Add a colour, unless the palette already has it, and take it in hand. */
export function addOwnColor(color) {
  setPen(color);
  if (!isPreset(color) && !ownColors().includes(color)) setPenColors([...ownColors(), color]);
}

export function removeOwnColor(color) {
  setPenColors(ownColors().filter((own) => own !== color));
}

/** After a change to the journal: don't keep a colour in hand that the palette no longer shows. */
export function checkPen() {
  if (!isPreset(pen) && !ownColors().includes(pen)) setPen(DEFAULT_COLOR);
}

/* ---------- Ticks ---------- */

/** The colour of a stored tick, 'theme' for one without its own, or null if the box is empty. */
export function tickColor(value) {
  if (value === true) return 'theme';
  return isColor(value?.color) ? value.color : null;
}

/** Black or white, whichever is easier to see on the colour. */
export function inkOn(color) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const part = parseInt(color.slice(i, i + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#2a2533' : '#ffffff';
}

export function paintTick(element, color) {
  const hasColor = color !== null && color !== 'theme';
  element.classList.toggle('is-inked', hasColor);
  if (hasColor) {
    element.style.setProperty('--tick', color);
    element.style.setProperty('--tick-ink', inkOn(color));
  }
}
