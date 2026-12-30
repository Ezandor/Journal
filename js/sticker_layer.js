/**
 * sticker_layer.js: draws the stickers and, in Sticker Mode, edits them.
 *
 * A sticker whose centre is over a block belongs to that block: its element
 * sits inside the block's element, so the browser itself keeps the two
 * together through typing, reordering, scaling and printing. Any other
 * sticker sits on the paper, in #sticker-layer.
 *
 * Neither container is a stacking context, so z-index orders all stickers on
 * the page together.
 */
import {
  newId, on, getDoc, getMode, setMode, getActivePage, addSticker, replaceSticker, deleteSticker, patchPage,
} from './state.js';
import { PAGE_WIDTH, getPageScale, getBlockElement } from './page_engine.js';
import { el, trackDrag } from './dom.js';

const MIN_SIDE = 14;
const MAX_SIDE = 1600;
const MIN_FRAME = 60; // screen pixels; below this the corner handles would cover the sticker
const NEW_SIDE = 140; // longest side of a freshly placed sticker
const PAGE_MIN_HEIGHT = 1056;
const PAGE_MAX_HEIGHT = 20000;

let desk;
let sheet;
let layer;
let bar;
let frame;
let selectedId = null;
const elements = new Map(); // sticker id -> { element, image }

const round = (value) => Math.round(value * 10) / 10;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const findSticker = (id) => getActivePage()?.stickers.find((sticker) => sticker.id === id) ?? null;

export function mountStickerLayer() {
  desk = document.getElementById('desk');
  sheet = document.getElementById('sheet');
  layer = document.getElementById('sticker-layer');
  bar = document.getElementById('sticker-bar');
  frame = createFrame();

  desk.addEventListener('pointerdown', onPointerDown);
  desk.addEventListener('focusin', (event) => {
    const id = event.target.closest?.('.sticker')?.dataset.sticker;
    if (id && getMode() === 'sticker') select(id);
  });
  desk.addEventListener('scroll', placeBar, { passive: true });
  // The page engine rescales the sheet in its own observer, which runs before this one.
  const observer = new ResizeObserver(renderSelection);
  observer.observe(desk);
  observer.observe(sheet);
  window.addEventListener('keydown', onKeyDown);
  mountBar();

  on('change', renderStickers);
  on('active', () => select(null));
  on('mode', () => select(null));
  renderStickers();
}

/* ---------- Coordinates ---------- */

/** Where a sticker's x and y count from, in page pixels. */
function originOf(blockId) {
  const block = blockId && getBlockElement(blockId);
  return block ? { x: block.offsetLeft + block.clientLeft, y: block.offsetTop + block.clientTop } : { x: 0, y: 0 };
}

function toPage({ blockId, ...sticker }) {
  const origin = originOf(blockId);
  return { ...sticker, x: sticker.x + origin.x, y: sticker.y + origin.y };
}

function toPagePoint(clientX, clientY) {
  const box = sheet.getBoundingClientRect();
  return { x: (clientX - box.left) / getPageScale(), y: (clientY - box.top) / getPageScale() };
}

function blockAt(x, y) {
  return getActivePage().blocks.find(({ id }) => {
    const block = getBlockElement(id);
    return x >= block.offsetLeft && x <= block.offsetLeft + block.offsetWidth &&
      y >= block.offsetTop && y <= block.offsetTop + block.offsetHeight;
  }) ?? null;
}

/** Keep a page-positioned sticker's centre on the sheet. */
function keepOnPage(sticker) {
  const { width, height } = sticker;
  return {
    ...sticker,
    x: clamp(sticker.x + width / 2, 0, PAGE_WIDTH) - width / 2,
    y: clamp(sticker.y + height / 2, 0, sheet.offsetHeight) - height / 2,
  };
}

/** Turn a page-positioned sticker into its stored form, attached to the block under its centre. */
function attach(pageSticker) {
  const sticker = keepOnPage(pageSticker);
  const block = blockAt(sticker.x + sticker.width / 2, sticker.y + sticker.height / 2);
  const origin = originOf(block?.id);
  return {
    ...sticker,
    ...(block && { blockId: block.id }),
    x: round(sticker.x - origin.x),
    y: round(sticker.y - origin.y),
    width: round(sticker.width),
    height: round(sticker.height),
    rotation: round(sticker.rotation),
  };
}

/* ---------- Rendering ---------- */

function renderStickers() {
  const page = getActivePage();
  const stickers = page?.stickers ?? [];
  const editable = getMode() === 'sticker';
  const kept = new Set();

  for (const sticker of stickers) {
    kept.add(sticker.id);
    if (!elements.has(sticker.id)) elements.set(sticker.id, createElement(sticker.id));
    const { element, image } = elements.get(sticker.id);
    const asset = Object.hasOwn(getDoc().assets, sticker.assetId) ? getDoc().assets[sticker.assetId] : null;

    if (image.dataset.asset !== sticker.assetId) {
      image.dataset.asset = sticker.assetId;
      element.classList.toggle('is-missing', !asset);
      if (asset) image.src = asset.dataUrl;
    }
    const label = asset?.name ?? 'Missing image';
    image.alt = label;
    image.style.opacity = sticker.opacity;
    image.style.transform = sticker.flipX ? 'scaleX(-1)' : '';
    element.style.zIndex = sticker.zIndex;
    if (editable) {
      element.tabIndex = 0;
      element.setAttribute('aria-label', `Sticker: ${label}`);
    } else {
      element.removeAttribute('tabindex');
    }
    setGeometry(element, sticker);
    const parent = (sticker.blockId && getBlockElement(sticker.blockId)) || layer;
    if (element.parentNode !== parent) parent.append(element);
  }

  for (const [id, { element }] of elements) {
    if (kept.has(id)) continue;
    element.remove();
    elements.delete(id);
  }

  // Blocks can shrink and shorten the page. Never leave a sticker beyond its end.
  const lowest = Math.max(0, ...stickers.filter((s) => !s.blockId).map((s) => s.y + s.height / 2));
  sheet.style.minHeight = lowest > PAGE_MIN_HEIGHT ? `${Math.min(PAGE_MAX_HEIGHT, Math.ceil(lowest))}px` : '';
  renderSelection();
}

function createElement(id) {
  const image = el('img', { draggable: 'false', alt: '' });
  const element = el('div', { class: 'sticker', role: 'img', 'data-sticker': id }, image);
  image.addEventListener('error', () => element.classList.add('is-missing'));
  return { element, image };
}

function setGeometry(element, { x, y, width, height, rotation }) {
  Object.assign(element.style, {
    left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, transform: `rotate(${rotation}deg)`,
  });
}

/** The frame fits the sticker, but stands off from a small one so there is still a middle to drag. */
function setFrame(sticker) {
  const least = MIN_FRAME / getPageScale();
  const width = Math.max(sticker.width, least);
  const height = Math.max(sticker.height, least);
  setGeometry(frame, {
    ...sticker, width, height, x: sticker.x - (width - sticker.width) / 2, y: sticker.y - (height - sticker.height) / 2,
  });
  frame.classList.toggle('is-roomy', width > sticker.width || height > sticker.height);
}

/* ---------- Selection ---------- */

function createFrame() {
  const corner = (sx, sy, name) => el('span', { class: 'sticker-corner', 'data-x': sx, 'data-y': sy, 'data-corner': name });
  return el('div', { class: 'sticker-frame', 'aria-hidden': 'true' },
    el('span', { class: 'sticker-stem' }),
    el('span', { class: 'sticker-rotate' }),
    corner(-1, -1, 'nw'), corner(1, -1, 'ne'), corner(1, 1, 'se'), corner(-1, 1, 'sw'));
}

function select(id, { focus = false } = {}) {
  selectedId = id;
  renderStickers();
  if (focus) focusSelected();
}

const focusSelected = () => elements.get(selectedId)?.element.focus({ preventScroll: true });

function renderSelection() {
  const sticker = getMode() === 'sticker' ? findSticker(selectedId) : null;
  if (!sticker) {
    selectedId = null;
    frame.remove();
    bar.hidden = true;
    return;
  }
  const { element } = elements.get(sticker.id);
  if (frame.parentNode !== element.parentNode) element.parentNode.append(frame);
  setFrame(sticker);
  // Near the top of the desk the rotate handle would be out of reach, so hang it below instead.
  const handle = frame.querySelector('.sticker-rotate');
  frame.classList.remove('is-handle-below');
  frame.classList.toggle('is-handle-below', handle.getBoundingClientRect().top < desk.getBoundingClientRect().top);

  const control = (name) => bar.querySelector(`[data-sticker-action="${name}"]`);
  control('forward').disabled = !findNeighbour(1);
  control('backward').disabled = !findNeighbour(-1);
  control('flip').setAttribute('aria-pressed', String(sticker.flipX));
  const opacity = document.getElementById('sticker-opacity');
  const percent = Math.round(sticker.opacity * 100);
  if (Number(opacity.value) !== percent) opacity.value = percent;
  bar.hidden = false;
  placeBar();
}

/** Keep the bar under the sticker, or above it if there is no room, always inside the desk. */
function placeBar() {
  if (bar.hidden || !elements.has(selectedId)) return;
  const box = frame.getBoundingClientRect();
  const handle = frame.querySelector('.sticker-rotate').getBoundingClientRect();
  const area = desk.getBoundingClientRect();
  const gap = 14;
  const below = Math.max(box.bottom, handle.bottom) + gap;
  const above = Math.min(box.top, handle.top) - gap - bar.offsetHeight;
  const lowest = area.bottom - bar.offsetHeight - 8;
  const top = below <= lowest || above < area.top + 8 ? below : above;
  const left = box.left + box.width / 2 - bar.offsetWidth / 2;
  bar.style.left = `${clamp(left, area.left + 8, Math.max(area.left + 8, area.right - bar.offsetWidth - 8))}px`;
  bar.style.top = `${clamp(top, area.top + 8, lowest)}px`;
}

/* ---------- Drag, resize, rotate ---------- */

function onPointerDown(event) {
  if (getMode() !== 'sticker' || event.button !== 0) return;
  const { target } = event;
  if (target.closest('.sticker-corner')) return startResize(event, Number(target.dataset.x), Number(target.dataset.y));
  if (target.closest('.sticker-rotate')) return startRotate(event);
  const id = target.closest('.sticker-frame') ? selectedId : target.closest('.sticker')?.dataset.sticker;
  if (!id) return select(null);
  event.preventDefault(); // or the browser moves focus, and Firefox starts an image drag
  select(id, { focus: true });
  return startMove(event);
}

/**
 * Run a gesture on the selected sticker. `transform(base, move, point)` gets
 * the page-positioned sticker as it was at the start and returns the new one.
 * The result is stored once, on release, so a gesture is a single undo step.
 */
function startGesture(event, transform, { highlight = false } = {}) {
  const stored = findSticker(selectedId);
  const base = toPage(stored);
  const origin = originOf(stored.blockId);
  const { element } = elements.get(selectedId);
  const startScroll = desk.scrollTop;
  let draft = base;
  let target = null;

  const setTarget = (block) => {
    target?.classList.remove('is-sticker-target');
    target = block;
    target?.classList.add('is-sticker-target');
  };

  trackDrag(event, {
    scroller: desk,
    onStart() { bar.hidden = true; },
    onFrame(point) {
      const move = {
        x: (point.x - event.clientX) / getPageScale(),
        y: (point.y - event.clientY + desk.scrollTop - startScroll) / getPageScale(),
      };
      draft = keepOnPage(transform(base, move, point));
      const local = { ...draft, x: draft.x - origin.x, y: draft.y - origin.y };
      setGeometry(element, local);
      setFrame(local);
      if (highlight) {
        const block = blockAt(draft.x + draft.width / 2, draft.y + draft.height / 2);
        setTarget(block && getBlockElement(block.id));
      }
    },
    onEnd(dropped) {
      setTarget(null);
      if (dropped) replaceSticker(getActivePage().id, attach(draft));
      else renderStickers();
      focusSelected();
    },
  });
}

function startMove(event) {
  startGesture(event, (base, move) => ({ ...base, x: base.x + move.x, y: base.y + move.y }), { highlight: true });
}

/** Resize from a corner. The opposite corner stays where it is, also when the sticker is rotated. */
function startResize(event, sx, sy) {
  startGesture(event, (base, move, { shift }) => {
    const angle = (base.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // The pointer's movement along the sticker's own axes, outwards being positive.
    const growX = (move.x * cos + move.y * sin) * sx;
    const growY = (-move.x * sin + move.y * cos) * sy;
    let width;
    let height;
    if (shift) {
      width = clamp(base.width + growX, MIN_SIDE, MAX_SIDE);
      height = clamp(base.height + growY, MIN_SIDE, MAX_SIDE);
    } else {
      const diagonal = base.width ** 2 + base.height ** 2;
      const wanted = 1 + (growX * base.width + growY * base.height) / diagonal;
      const ratio = clamp(wanted, MIN_SIDE / Math.min(base.width, base.height), MAX_SIDE / Math.max(base.width, base.height));
      width = base.width * ratio;
      height = base.height * ratio;
    }
    const shiftX = ((width - base.width) / 2) * sx;
    const shiftY = ((height - base.height) / 2) * sy;
    const centreX = base.x + base.width / 2 + shiftX * cos - shiftY * sin;
    const centreY = base.y + base.height / 2 + shiftX * sin + shiftY * cos;
    return { ...base, width, height, x: centreX - width / 2, y: centreY - height / 2 };
  });
}

function startRotate(event) {
  const offset = frame.classList.contains('is-handle-below') ? -90 : 90; // the handle's own direction
  startGesture(event, (base, _move, point) => {
    // Rotation is about the centre, so the bounding box's centre is the sticker's.
    const box = elements.get(selectedId).element.getBoundingClientRect();
    const angle = Math.atan2(point.y - (box.top + box.height / 2), point.x - (box.left + box.width / 2));
    let degrees = (angle * 180) / Math.PI + offset;
    if (point.shift) degrees = Math.round(degrees / 15) * 15;
    return { ...base, rotation: ((degrees % 360) + 360) % 360 };
  });
}

/* ---------- Commands ---------- */

const inOrder = (stickers) => stickers.toSorted((a, b) => a.zIndex - b.zIndex);

/** The nearest sticker in front (1) or behind (-1) that touches the selected one. */
function findNeighbour(step) {
  const order = inOrder(getActivePage().stickers);
  const box = elements.get(selectedId).element.getBoundingClientRect();
  const touches = ({ id }) => {
    const other = elements.get(id).element.getBoundingClientRect();
    return box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom;
  };
  for (let i = order.findIndex((s) => s.id === selectedId) + step; i >= 0 && i < order.length; i += step) {
    if (touches(order[i])) return order[i];
  }
  return null;
}

function restack(step) {
  const neighbour = findNeighbour(step);
  if (!neighbour) return;
  const page = getActivePage();
  const order = inOrder(page.stickers).filter((s) => s.id !== selectedId);
  const index = order.findIndex((s) => s.id === neighbour.id) + (step > 0 ? 1 : 0);
  order.splice(index, 0, findSticker(selectedId));
  const zIndexes = new Map(order.map((sticker, i) => [sticker.id, i + 1]));
  patchPage(page.id, { stickers: page.stickers.map((s) => ({ ...s, zIndex: zIndexes.get(s.id) })) }, { reason: 'sticker' });
}

const topIndex = () => Math.max(0, ...getActivePage().stickers.map((sticker) => sticker.zIndex)) + 1;

const COMMANDS = {
  forward: () => restack(1),
  backward: () => restack(-1),
  flip: (page, sticker) => replaceSticker(page.id, { ...sticker, flipX: !sticker.flipX }),
  duplicate: (page, sticker) => {
    const from = toPage(sticker);
    const copy = attach({ ...from, id: newId('stk'), x: from.x + 20, y: from.y + 20, zIndex: topIndex() });
    addSticker(page.id, copy, copy.assetId, null);
    select(copy.id, { focus: true });
  },
  delete: (page, sticker) => {
    deleteSticker(page.id, sticker.id);
    desk.focus({ preventScroll: true });
  },
};

function mountBar() {
  bar.addEventListener('click', (event) => {
    const command = event.target.closest('[data-sticker-action]')?.dataset.stickerAction;
    if (command) COMMANDS[command](getActivePage(), findSticker(selectedId));
  });
  document.getElementById('sticker-opacity').addEventListener('input', (event) => {
    replaceSticker(getActivePage().id, { ...findSticker(selectedId), opacity: Number(event.target.value) / 100 }, {
      coalesce: `opacity:${selectedId}`,
    });
  });
}

function onKeyDown(event) {
  const { target, key } = event;
  const sticker = getMode() === 'sticker' && findSticker(selectedId);
  if (!sticker || event.ctrlKey || event.metaKey || event.altKey) return;
  if (target !== document.body && !desk.contains(target) && !bar.contains(target)) return;
  if (key === 'Escape') {
    select(null);
    desk.focus({ preventScroll: true });
    return;
  }
  if (target.matches('input')) return; // arrows belong to the opacity slider

  if (key === 'Delete' || key === 'Backspace') {
    event.preventDefault();
    COMMANDS.delete(getActivePage(), sticker);
    return;
  }
  const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (!direction) return;
  event.preventDefault();
  const step = event.shiftKey ? 10 : 1;
  const from = toPage(sticker);
  replaceSticker(getActivePage().id, attach({ ...from, x: from.x + direction[0] * step, y: from.y + direction[1] * step }), {
    coalesce: `nudge:${sticker.id}`,
  });
  if (!bar.contains(target)) focusSelected();
}

/* ---------- Placing new stickers ---------- */

/** Put an image on the open page, centred on a page point or in the middle of what is visible. */
export function placeSticker(assetId, asset, point = null) {
  const page = getActivePage();
  if (!page) return;
  setMode('sticker');
  const ratio = NEW_SIDE / Math.max(asset.width, asset.height, 1);
  const width = Math.max(MIN_SIDE, asset.width * ratio);
  const height = Math.max(MIN_SIDE, asset.height * ratio);
  const centre = point ?? visibleCentre(page.stickers.length);
  const sticker = attach({
    id: newId('stk'), assetId, x: centre.x - width / 2, y: centre.y - height / 2, width, height,
    rotation: 0, zIndex: topIndex(), opacity: 1, flipX: false,
  });
  addSticker(page.id, sticker, assetId, asset);
  select(sticker.id, { focus: true });
}

/** Successive stickers step aside, so they don't land exactly on top of each other. */
function visibleCentre(count) {
  const view = desk.getBoundingClientRect();
  const page = sheet.getBoundingClientRect();
  const top = Math.max(view.top, page.top);
  const bottom = Math.min(view.bottom, page.bottom);
  const { y } = toPagePoint(0, (top + bottom) / 2);
  const offset = ((count % 5) - 2) * 24;
  return { x: PAGE_WIDTH / 2 + offset, y: y + offset };
}

/** Drag an image from the library onto the page. */
export function startLibraryDrag(event, assetId, asset) {
  const ghost = el('img', { class: 'sticker-ghost', src: asset.dataUrl, alt: '' });
  const size = (NEW_SIDE / Math.max(asset.width, asset.height, 1)) * getPageScale();
  Object.assign(ghost.style, { width: `${asset.width * size}px`, height: `${asset.height * size}px` });
  let last = null;
  trackDrag(event, {
    scroller: desk,
    onStart() { document.body.append(ghost); },
    onFrame({ x, y }) {
      last = { x, y };
      ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    },
    onEnd(dropped) {
      ghost.remove();
      if (dropped && isOverDesk(last)) placeSticker(assetId, asset, toPagePoint(last.x, last.y));
    },
  });
}

/** Place image files dropped from outside the browser. */
export const dropPoint = (event) => (isOverDesk({ x: event.clientX, y: event.clientY }) ? toPagePoint(event.clientX, event.clientY) : null);

function isOverDesk({ x, y }) {
  const area = desk.getBoundingClientRect();
  return x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
}

