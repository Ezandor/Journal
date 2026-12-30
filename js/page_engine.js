/**
 * page_engine.js: draws the open page and edits its layout.
 *
 * A sheet is always PAGE_WIDTH logical pixels wide. Narrow screens scale the
 * whole sheet with a transform instead of reflowing it, so a sticker's x/y
 * keeps pointing at the same spot on the page.
 *
 * Blocks sit on a 12-column grid. Rendering is keyed: a block's element is
 * rebuilt only when the block itself changed, so typing in one never disturbs
 * another. sticker_layer.js puts stickers on top.
 */
import {
  UNTITLED, COL_SPANS, on, getMode, getPage, getActivePage, getActivePageId, renamePage,
  updateBlock, patchPage, insertBlock, moveBlock, duplicateBlock, deleteBlock,
} from './state.js';
import { getBlockType, createBlock, renderBlockSettings } from './block_registry.js';
import { setPath } from './block_parts.js';
import { el, icon, keepFocus, findField, placePopover, trackDrag } from './dom.js';

export const PAGE_WIDTH = 816;
const PAGE_MARGIN = 48; // these two match .block-layer in blocks.css
const GRID_GAP = 20;

let desk;
let frame;
let sheet;
let layer;
let settingsPanel;
let scale = 1;

/** Screen pixels per logical page pixel. Pointer deltas must be divided by this. */
export const getPageScale = () => scale;

/** The element of a block on the open page. */
export const getBlockElement = (id) => drawn.get(id)?.element ?? null;

export function mountPageEngine() {
  desk = document.getElementById('desk');
  frame = document.getElementById('sheet-frame');
  sheet = document.getElementById('sheet');
  layer = document.getElementById('block-layer');
  settingsPanel = document.getElementById('block-settings');

  const observer = new ResizeObserver(fitSheet);
  observer.observe(desk);
  observer.observe(sheet);

  layer.addEventListener('pointerdown', startBlockDrag);
  layer.addEventListener('keydown', moveWithKeyboard);

  on('change', ({ liveBlockId }) => renderPage(liveBlockId));
  on('mode', () => renderPage());
  on('active', () => {
    renderPage();
    desk.scrollTo(0, 0);
  });
  renderPage();
}

function fitSheet() {
  if (frame.hidden) return;
  const style = getComputedStyle(desk);
  const available = desk.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  scale = Math.min(1, available / PAGE_WIDTH);
  sheet.style.transform = scale === 1 ? '' : `scale(${scale})`;
  // Keep ruled lines one screen pixel thick, or they vanish on phones.
  sheet.style.setProperty('--rule-weight', `${1 / scale}px`);
  sheet.style.setProperty('--unscale', 1 / scale); // for handles that keep their screen size
  frame.style.width = `${PAGE_WIDTH * scale}px`;
  frame.style.height = `${sheet.offsetHeight * scale}px`;
}

/* ---------- Rendering ---------- */

/** block id -> { block, dependency, mode, element } as last drawn */
const drawn = new Map();

/** `liveBlockId` is the block being typed in: its element already shows the change. */
function renderPage(liveBlockId = null) {
  const page = getActivePage();
  const mode = getMode();
  frame.hidden = !page;
  document.getElementById('empty-state').hidden = Boolean(page);
  document.body.dataset.mode = mode;
  if (!page) return;
  sheet.dataset.paper = page.paperStyle;
  sheet.setAttribute('aria-label', page.title || UNTITLED);
  document.getElementById('page-hint').hidden = page.blocks.length > 0;

  keepFocus(layer, () => {
    page.blocks.forEach((block, i) => {
      const dependency = getBlockType(block.type)?.dependsOn?.(page);
      let entry = drawn.get(block.id);
      const isCurrent = entry && entry.mode === mode &&
        (block.id === liveBlockId || (entry.block === block && entry.dependency === dependency));
      if (isCurrent) {
        entry.block = block;
        entry.dependency = dependency;
        entry.element.setAttribute('aria-label', blockName(block));
      } else {
        entry?.element.remove();
        entry = { block, dependency, mode, element: renderBlock(block, page, mode) };
        drawn.set(block.id, entry);
      }
      // Move only what is out of place: moving an element drops its focus.
      if (layer.children[i] !== entry.element) layer.insertBefore(entry.element, layer.children[i] ?? null);
    });
    const kept = new Set(page.blocks.map((block) => block.id));
    for (const [id, entry] of drawn) {
      if (kept.has(id)) continue;
      entry.element.remove();
      drawn.delete(id);
    }
  });
}

const blockName = (block) => block.title || getBlockType(block.type)?.label || 'Block';

function renderBlock(block, page, mode) {
  const type = getBlockType(block.type);
  const isLayout = mode === 'layout';
  const body = el('div', { class: 'block-body' }, renderBody(type, block, page));
  // Inert content can't be focused or clicked, so outside Write Mode no field can get in the way of a drag.
  body.inert = mode !== 'write';

  return el('section', {
    class: 'block',
    'data-block': block.id,
    'data-type': block.type,
    'aria-label': blockName(block),
    style: `--span:${block.colSpan}`,
  },
  isLayout ? renderBlockBar(block, type) : block.title && !type?.untitled && el('h3', { class: 'block-title' }, block.title),
  body);
}

function renderBody(type, block, page) {
  if (!type) {
    return el('p', { class: 'block-problem' }, 'This version of the app can’t show this block. Its content is kept in your journal.');
  }
  try {
    return type.render(block, createContext(block, page));
  } catch (error) {
    console.warn(`Could not draw block ${block.id}:`, error);
    return el('p', { class: 'block-problem' }, 'This block’s content could not be read. It is kept in your journal unchanged.');
  }
}

function createContext(block, page) {
  return {
    page,
    set(path, value) {
      updateBlock(page.id, block.id, (draft) => setPath(draft.data, path, value), {
        coalesce: `${block.id}:${path}`, liveBlockId: block.id,
      });
    },
    update(mutate, focusKey) {
      updateBlock(page.id, block.id, mutate);
      const element = drawn.get(block.id)?.element;
      if (focusKey && element) findField(element, focusKey)?.focus();
    },
    renamePage(title) {
      renamePage(page.id, title, { coalesce: `title:${page.id}`, liveBlockId: block.id });
    },
  };
}

/* ---------- Layout Mode: the bar on each block ---------- */

const SPAN_LABELS = { 4: ['⅓', 'One third'], 6: ['½', 'Half'], 8: ['⅔', 'Two thirds'], 12: ['Full', 'Full width'] };

function renderBlockBar(block, type) {
  const pageId = getActivePageId();
  const name = blockName(block);
  const tool = (iconName, label, onclick, key) => el('button', {
    type: 'button', class: 'bar-btn', 'aria-label': `${label}: ${name}`, title: label, 'data-f': key, onclick,
  }, icon(iconName));

  return el('div', { class: 'block-bar' },
    el('button', {
      type: 'button', class: 'bar-btn block-grip', 'data-f': 'bar.grip',
      'aria-label': `Move ${name}. Use the arrow keys.`, title: 'Drag to move',
    }, icon('grip')),
    type?.untitled
      ? el('span', { class: 'bar-name' }, type.label)
      : el('input', {
        type: 'text', class: 'bar-title', 'data-f': 'bar.title', 'aria-label': 'Block title', placeholder: 'No title',
        value: block.title, maxlength: 200, autocomplete: 'off',
        oninput: (event) => updateBlock(pageId, block.id, (draft) => { draft.title = event.target.value; }, {
          coalesce: `${block.id}:title`, liveBlockId: block.id,
        }),
      }),
    el('div', { class: 'bar-tools' },
      el('div', { class: 'span-picker', role: 'group', 'aria-label': 'Width' },
        COL_SPANS.map((span) => el('button', {
          type: 'button', 'data-f': `bar.span.${span}`, 'aria-pressed': String(block.colSpan === span),
          'aria-label': SPAN_LABELS[span][1], title: SPAN_LABELS[span][1],
          onclick: () => setBlockSpan(pageId, block, span),
        }, SPAN_LABELS[span][0]))),
      type && tool('settings', 'Settings', (event) => openSettings(block.id, event.currentTarget), 'bar.settings'),
      tool('copy', 'Duplicate', () => duplicateBlock(pageId, block.id), 'bar.copy'),
      tool('trash', 'Delete', () => deleteBlock(pageId, block.id), 'bar.delete')));
}

const blockWidth = (span) => ((PAGE_WIDTH - 2 * PAGE_MARGIN + GRID_GAP) / 12) * span - GRID_GAP;

/** Change a block's width, keeping each attached sticker at the same relative place across it. */
function setBlockSpan(pageId, block, span) {
  if (block.colSpan === span) return;
  const ratio = blockWidth(span) / blockWidth(block.colSpan);
  const page = getPage(pageId);
  patchPage(pageId, {
    blocks: page.blocks.map((b) => (b.id === block.id ? { ...b, colSpan: span } : b)),
    stickers: page.stickers.map((s) => (s.blockId === block.id
      ? { ...s, x: Math.round(((s.x + s.width / 2) * ratio - s.width / 2) * 10) / 10 }
      : s)),
  }, { reason: 'block' });
}

function openSettings(blockId, anchor) {
  const pageId = getActivePageId();
  const getBlock = () => getPage(pageId).blocks.find((block) => block.id === blockId);
  renderBlockSettings(settingsPanel, getBlock, (mutate, coalesceKey = null) => {
    updateBlock(pageId, blockId, mutate, { coalesce: coalesceKey && `${blockId}:config.${coalesceKey}` });
  });
  settingsPanel.showPopover();
  placePopover(settingsPanel, anchor);
  settingsPanel.querySelector('input, select')?.focus();
}

function moveWithKeyboard(event) {
  if (!event.target.closest('.block-grip')) return;
  const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const { block: id } = event.target.closest('.block').dataset;
  const page = getActivePage();
  moveBlock(page.id, id, page.blocks.findIndex((block) => block.id === id) + step);
  drawn.get(id).element.scrollIntoView({ block: 'nearest' });
}

/* ---------- Adding blocks ---------- */

/** Add a new block to the open page and bring it into view. */
export function addBlock(type, index = null) {
  const page = getActivePage();
  if (!page) return;
  const block = createBlock(type);
  const atStart = getBlockType(type).placement === 'start';
  insertBlock(page.id, block, index ?? (atStart ? 0 : page.blocks.length));
  const { element } = drawn.get(block.id);
  element.classList.add('is-new');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
}

/** Drag a new block from the palette onto the page. */
export function startPaletteDrag(event, type) {
  if (getActivePage()) dragToSlot(event, { label: getBlockType(type).label, onDrop: (slot) => addBlock(type, slot) });
}

/* ---------- Dragging blocks ---------- */

/**
 * Mouse and pen drag from anywhere on a block. Touch drags from the grip only,
 * so a swipe still scrolls the page.
 */
function startBlockDrag(event) {
  if (getMode() !== 'layout' || event.button !== 0) return;
  const element = event.target.closest('.block');
  const onGrip = event.target.closest('.block-grip');
  if (!element || (!onGrip && (event.pointerType === 'touch' || event.target.closest('input, button')))) return;

  const page = getActivePage();
  const from = page.blocks.findIndex((block) => block.id === element.dataset.block);
  dragToSlot(event, {
    label: element.getAttribute('aria-label'),
    element,
    from,
    onDrop: (slot) => moveBlock(page.id, element.dataset.block, slot > from ? slot - 1 : slot),
  });
}

/** Drag a label over the page, show where the block would land, and report the slot it is dropped on. */
function dragToSlot(event, { label, element = null, from = null, onDrop }) {
  const chip = el('div', { class: 'drag-chip' }, label);
  const line = el('div', { class: 'slot-line' });
  let target = null;

  trackDrag(event, {
    scroller: desk,
    onStart() {
      element?.classList.add('is-dragging');
      document.body.append(chip);
      sheet.append(line);
    },
    onFrame({ x, y }) {
      chip.style.transform = `translate(${x + 14}px, ${y + 10}px)`;
      target = findSlot(x, y);
      // Next to its own place, a block would not move.
      if (target && from !== null && (target.slot === from || target.slot === from + 1)) target = null;
      line.hidden = !target?.line;
      if (target?.line) Object.assign(line.style, target.line);
      sheet.classList.toggle('is-drop-target', target?.slot === 0 && !target.line);
    },
    onEnd(dropped) {
      element?.classList.remove('is-dragging');
      sheet.classList.remove('is-drop-target');
      chip.remove();
      line.remove();
      if (dropped && target) onDrop(target.slot);
    },
  });
}

/**
 * The gap between blocks nearest to a screen point, as { slot, line }, or null
 * outside the page. `line` is the marker's box in page pixels.
 */
function findSlot(x, y) {
  const area = desk.getBoundingClientRect();
  if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null;
  const boxes = [...layer.children].map((node, index) => ({ index, rect: node.getBoundingClientRect() }));
  if (!boxes.length) return { slot: 0, line: null };

  const rows = [];
  for (const box of boxes) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].rect.top - box.rect.top) < 2) row.push(box);
    else rows.push([box]);
  }
  const distance = (low, high, value) => Math.max(low - value, value - high, 0);
  const nearest = (list, measure) => list.reduce((best, item) => (measure(item) < measure(best) ? item : best));
  const row = nearest(rows, ([{ rect }]) => distance(rect.top, rect.bottom, y));
  const { index, rect } = nearest(row, (box) => distance(box.rect.left, box.rect.right, x));

  // A lone block splits into top and bottom halves, unless the pointer is in the free space beside it.
  const sideways = row.length > 1 || x > rect.right;
  const after = sideways ? x > rect.left + rect.width / 2 : y > rect.top + rect.height / 2;
  const origin = sheet.getBoundingClientRect();
  const px = (value) => `${value / scale}px`;
  const toGapCentre = (after ? 1 : -1) * (GRID_GAP / 2) * scale;
  const line = sideways
    ? { left: px((after ? rect.right : rect.left) + toGapCentre - origin.left), top: px(rect.top - origin.top), width: '0px', height: px(rect.height) }
    : { left: px(rect.left - origin.left), top: px((after ? rect.bottom : rect.top) + toGapCentre - origin.top), width: px(rect.width), height: '0px' };
  return { slot: after ? index + 1 : index, line };
}
