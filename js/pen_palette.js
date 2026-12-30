/**
 * pen_palette.js: the floating palette of Write Mode, and the window that adds
 * colours to it. It is only there on pages that have tick boxes.
 */
import { on, getMode } from './state.js';
import { PRESET_COLORS, MAX_OWN_COLORS, getPen, setPen, ownColors, addOwnColor, removeOwnColor, checkPen, paintTick } from './pen.js';
import { createColorWheel } from './color_wheel.js';
import { rovingFocus } from './block_parts.js';
import { el, icon } from './dom.js';

const PHONE = 720; // below this there is no room beside the page, so the palette starts folded
const ROOMY = 984; // from here on the space beside the page is wide enough by itself

const $ = (id) => document.getElementById(id);

let palette;
let swatches;
let fold;
let isPhone = null;
let isFolded = false;

export function mountPenPalette() {
  palette = $('pen-palette');
  fold = el('button', { type: 'button', class: 'pen-btn pen-fold', onclick: () => setFolded(!isFolded) }, icon('pen'));
  swatches = el('div', { class: 'pen-swatches', role: 'group', 'aria-label': 'Colours' });
  palette.append(fold, swatches, el('button', {
    type: 'button', class: 'pen-btn pen-add', 'aria-label': 'Add a colour', title: 'Add a colour', onclick: openColorDialog,
  }, icon('plus')));
  mountColorDialog();

  new ResizeObserver(fit).observe(palette.parentElement);
  on('change', render);
  on('active', render);
  on('mode', render);
  render();
}

function render() {
  checkPen();
  // Runs after the page engine has drawn the page, see main.js.
  palette.hidden = getMode() !== 'write' || !$('block-layer').querySelector('.check');
  renderSwatches();
  fit();
}

/** Beside the page if there is room. On a narrower tablet the page makes room, and on a phone the palette lies over it. */
function fit() {
  const width = palette.parentElement.clientWidth;
  if (isPhone !== width < PHONE) {
    isPhone = width < PHONE;
    setFolded(isPhone);
  }
  $('desk').classList.toggle('has-pen-strip', !palette.hidden && !isPhone && width < ROOMY);
}

function setFolded(folded) {
  isFolded = folded;
  palette.classList.toggle('is-folded', folded);
  const label = folded ? 'Show the pen colours' : 'Hide the pen colours';
  fold.title = label;
  fold.setAttribute('aria-label', label);
  fold.setAttribute('aria-expanded', String(!folded));
}

let drawn = '';

function renderSwatches() {
  const own = ownColors();
  const pen = getPen();
  const next = [pen, ...own].join();
  if (next === drawn) return;
  drawn = next;
  palette.style.setProperty('--pen', pen);

  const hadFocus = swatches.contains(document.activeElement);
  const buttons = [...PRESET_COLORS, ...own.map((color) => [`Your colour ${color}`, color])].map(([name, color]) => el('button', {
    type: 'button', class: 'pen-swatch', style: `--color:${color}`, 'aria-label': name, title: name, 'aria-pressed': String(color === pen),
    onclick: () => {
      setPen(color);
      renderSwatches();
      if (isPhone) setFolded(true);
    },
  }));
  const top = swatches.scrollTop;
  const list = el('div', { class: 'pen-list' }, buttons);
  rovingFocus(list, buttons);
  swatches.replaceChildren(list);
  swatches.scrollTop = top;
  const chosen = buttons.find((button) => button.getAttribute('aria-pressed') === 'true');
  if (hadFocus) chosen?.focus({ preventScroll: true });
}

/* ---------- Adding a colour ---------- */

let wheel;
let sample;

function mountColorDialog() {
  sample = el('span', { class: 'color-sample', 'aria-hidden': 'true' });
  wheel = createColorWheel((color) => paintTick(sample, color));
  $('color-wheel').append(wheel.element);
  $('color-sample').append(sample);
  $('color-dialog').addEventListener('close', () => {
    if ($('color-dialog').returnValue !== 'ok') return;
    addOwnColor(wheel.get());
    render();
    swatches.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  });
}

function openColorDialog() {
  wheel.set(getPen());
  paintTick(sample, wheel.get());
  renderOwnColors();
  $('color-dialog').returnValue = '';
  $('color-dialog').showModal();
}

function renderOwnColors() {
  const own = ownColors();
  $('own-colors').hidden = own.length === 0;
  $('own-colors-list').replaceChildren(...own.map((color) => el('button', {
    type: 'button', class: 'own-color', style: `--color:${color}`, 'aria-label': `Remove ${color}`, title: 'Remove this colour',
    onclick: () => {
      removeOwnColor(color);
      renderOwnColors();
    },
  }, icon('close'))));
  $('color-ok').disabled = own.length >= MAX_OWN_COLORS;
  $('color-full').hidden = own.length < MAX_OWN_COLORS;
}
