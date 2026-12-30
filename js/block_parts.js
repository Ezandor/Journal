/**
 * block_parts.js: what the journal widgets are made of. Checks for values that
 * may come from an imported file, date helpers, and shared form fields.
 */
import { el, icon } from './dom.js';
import { getPen, tickColor, paintTick } from './pen.js';

/* ---------- Reading untrusted values ---------- */

export const str = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
export const arr = (value) => (Array.isArray(value) ? value : []);
export const obj = (value) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {});
export const int = (value, min, max, fallback) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;

/** Set a dotted path, creating the containers it needs. `undefined` removes the entry. */
export function setPath(target, path, value) {
  const keys = path.split('.');
  let node = target;
  keys.forEach((key, i) => {
    if (Array.isArray(node)) while (node.length < Number(key)) node.push(null);
    if (i === keys.length - 1) {
      if (value === undefined) delete node[key];
      else node[key] = value;
      return;
    }
    if (node[key] === null || typeof node[key] !== 'object') node[key] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    node = node[key];
  });
}

/* ---------- Dates ---------- */

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const pad2 = (n) => String(n).padStart(2, '0');

export function todayIso(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Monday = 0. Built from parts, because parsing the string would read it as UTC. */
export function weekday(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return (new Date(year, month - 1, day).getDay() + 6) % 7;
}

/* ---------- Shared parts ---------- */

/** Multi-line field that grows with its text. The wrapper mirrors the text to set the height, so it also holds in print. */
export function writeField(ctx, path, value, { label, placeholder = null, lines = 1, className = '', onkeydown = null } = {}) {
  const area = el('textarea', {
    rows: 1,
    'data-f': path,
    'aria-label': label,
    placeholder,
    value: str(value),
    onkeydown,
    oninput: () => {
      wrap.dataset.value = area.value;
      ctx.set(path, area.value);
    },
  });
  const wrap = el('div', { class: `grow ${className}`, style: `--lines:${lines}`, 'data-value': area.value }, area);
  return wrap;
}

/**
 * A tick box, filled with the pen's colour. Another colour goes over a tick
 * that is there, and the same colour takes it away. `around` is an element
 * that shows the colour too.
 */
export function checkField(ctx, path, value, label, around = null) {
  let color = tickColor(value);
  const box = el('input', {
    type: 'checkbox',
    class: 'check',
    'data-f': path,
    'aria-label': label,
    onchange: () => {
      color = color === getPen() ? null : getPen();
      show();
      ctx.set(path, color === null ? false : { color });
    },
  });
  const show = () => {
    box.checked = color !== null;
    paintTick(box, color);
    if (around) paintTick(around, color);
  };
  show();
  return box;
}

export const addButton = (label, onclick) =>
  el('button', { type: 'button', class: 'add-btn', onclick }, icon('plus'), label);

export const removeButton = (label, onclick) =>
  el('button', { type: 'button', class: 'remove-btn', 'aria-label': label, title: label, onclick }, icon('close'));

/**
 * Rating slider that starts out unanswered. The value is null until the user
 * touches it, so a resting thumb is never mistaken for a rating.
 */
export function sliderField(ctx, path, value, { min, max, step = 1, unit = '', label, minLabel = '', maxLabel = '' }) {
  const isSet = Number.isFinite(value);
  const input = el('input', {
    type: 'range', min, max, step, 'data-f': path, 'aria-label': label,
    value: isSet ? value : Math.round((min + max) / 2),
    'aria-valuetext': isSet ? `${value}${unit}` : 'Not set',
    oninput: store,
    // Clicking exactly on the resting thumb fires no input event, but is still an answer.
    onclick: () => { if (wrap.classList.contains('is-unset')) store(); },
  });
  function store() {
    input.setAttribute('aria-valuetext', `${input.value}${unit}`);
    wrap.classList.remove('is-unset');
    output.textContent = `${input.value}${unit}`;
    clear.hidden = false;
    ctx.set(path, Number(input.value));
  }
  const output = el('output', { class: 'scale-value' }, isSet ? `${input.value}${unit}` : '–');
  const clear = removeButton('Clear rating', () => ctx.update((block) => setPath(block.data, path, null), path));
  clear.hidden = !isSet;
  const end = (number, text) => el('span', {}, [`${number}${unit}`, text].filter(Boolean).join(' · '));
  const wrap = el('div', { class: `scale ${isSet ? '' : 'is-unset'}` },
    el('div', { class: 'scale-row' }, input, output, clear),
    el('div', { class: 'scale-ends' }, end(min, minLabel), end(max, maxLabel)));
  return wrap;
}

/** ‹ label › control, for stepping through months or years. */
export function stepper(label, what, step) {
  const button = (by, name, key) => el('button', {
    type: 'button', class: 'step-btn', 'data-f': `step.${key}`, 'aria-label': `${name} ${what}`, title: `${name} ${what}`,
    onclick: () => step(by),
  }, icon(key));
  return el('div', { class: 'stepper' }, button(-1, 'Previous', 'left'), el('span', {}, label), button(1, 'Next', 'right'));
}

/**
 * Make a large set of buttons one tab stop with arrow-key movement.
 * `columns` is how far up and down go; without it they act like left and right.
 */
export function rovingFocus(container, items, columns = 1) {
  items.forEach((item, i) => item.setAttribute('tabindex', i === 0 ? '0' : '-1'));
  container.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    const target = items[items.indexOf(event.target) + step];
    if (!step || !items.includes(event.target)) return;
    event.preventDefault();
    target?.focus();
  });
  container.addEventListener('focusin', (event) => {
    if (!items.includes(event.target)) return;
    for (const item of items) item.setAttribute('tabindex', item === event.target ? '0' : '-1');
  });
}
