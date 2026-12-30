/**
 * state.js: central store, event pub/sub and undo/redo.
 *
 * The journal document is treated as immutable. Every change builds a new
 * document that shares its untouched parts with the previous one, so a history
 * entry is just a reference: 30 undo steps do not mean 30 copies of every
 * embedded image, and `prev.assets === next.assets` is a reliable
 * "nothing changed here" test for storage.js.
 *
 * Events:
 *   change   { reason, pageId, liveBlockId, info }  the document changed
 *   active   { pageId }                       a different page was opened
 *   mode     { mode }                         Write, Layout or Stickers was chosen
 *   history  { canUndo, canRedo }             undo/redo availability may have changed
 */

export const SCHEMA_VERSION = 1;
export const HISTORY_LIMIT = 30;
export const COALESCE_MS = 1000;

export const THEMES = ['lavender', 'blush', 'beige', 'slate'];
export const PAPER_STYLES = ['blank', 'lined', 'dotted', 'grid'];
export const COL_SPANS = [4, 6, 8, 12];
export const MODES = ['write', 'layout', 'sticker'];
export const UNTITLED = 'Untitled page';

/* ---------- Factories and helpers ---------- */

/** Short random id. getRandomValues also works on plain-http LAN addresses, unlike randomUUID. */
export function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** Deep copy for JSON-shaped data. Strings are shared, so large data URLs cost nothing. */
export function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (value === null || typeof value !== 'object') return value;
  const copy = {};
  for (const key of Object.keys(value)) {
    if (key !== '__proto__') copy[key] = clone(value[key]);
  }
  return copy;
}

export function createPage(overrides = {}) {
  return {
    id: newId('pg'),
    title: '',
    category: 'Notes',
    paperStyle: 'dotted',
    blocks: [],
    stickers: [],
    ...overrides,
  };
}

export function createJournal() {
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: { title: 'My Journal', theme: 'lavender', updatedAt: new Date().toISOString() },
    assets: {},
    customTemplates: [],
    pages: [createPage()],
  };
}

/** Copy a page and give it, its blocks and its stickers fresh ids. */
export function copyPage(page) {
  const copy = clone(page);
  copy.id = newId('pg');
  const newIds = new Map();
  for (const block of copy.blocks) {
    newIds.set(block.id, newId('blk'));
    block.id = newIds.get(block.id);
  }
  for (const sticker of copy.stickers) {
    sticker.id = newId('stk');
    if (sticker.blockId) sticker.blockId = newIds.get(sticker.blockId);
  }
  return copy;
}

/* ---------- Pub/sub ---------- */

const listeners = new Map();

export function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event).delete(handler);
}

function emit(event, detail) {
  for (const handler of [...(listeners.get(event) ?? [])]) handler(detail);
}

/* ---------- Store ---------- */

let doc = createJournal();
let activePageId = doc.pages[0].id;
let mode = 'write'; // view state: not saved and not undoable
let undoStack = []; // steps: { before: { doc, pageId }, after: { doc, pageId } }
let redoStack = [];
let lastCoalesce = { key: null, at: 0 };

export const getDoc = () => doc;
export const getActivePageId = () => activePageId;
export const getPage = (id) => doc.pages.find((page) => page.id === id) ?? null;
export const getActivePage = () => getPage(activePageId);
export const getMode = () => mode;
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

const stamped = (next) => ({
  ...next,
  meta: { ...next.meta, updatedAt: new Date().toISOString() },
});

const existingPageId = (id) => (getPage(id) ? id : doc.pages[0]?.id ?? null);

const emitHistory = () => emit('history', { canUndo: canUndo(), canRedo: canRedo() });

/** Load a document without recording history (startup, or a sync from another tab). */
export function initStore(nextDoc, pageId = null) {
  doc = nextDoc;
  activePageId = existingPageId(pageId);
  undoStack = [];
  redoStack = [];
  lastCoalesce = { key: null, at: 0 };
  emit('change', { reason: 'init', pageId: null, liveBlockId: null });
  emit('active', { pageId: activePageId });
  emitHistory();
}

/**
 * Replace the document and record one undo step.
 *   reason    short name for the change, passed on to listeners
 *   pageId    the page affected, if only one is
 *   openPage  page to open as part of this step
 *   coalesce  steps with the same key less than COALESCE_MS apart merge, so a
 *             burst of typing or a drag is a single undo
 *   liveBlockId  the block whose DOM already shows this change because the user
 *             is typing in it, so the page engine must not rebuild it
 *   info      anything else listeners need to describe the change
 */
export function commit(nextDoc, options = {}) {
  const { reason = 'edit', pageId = null, openPage, coalesce = null, liveBlockId = null, info = null } = options;
  const now = Date.now();
  const merge =
    coalesce !== null &&
    coalesce === lastCoalesce.key &&
    now - lastCoalesce.at < COALESCE_MS &&
    undoStack.length > 0;

  const before = { doc, pageId: activePageId };
  const previousActive = activePageId;
  doc = reason === 'import' ? nextDoc : stamped(nextDoc); // an imported journal keeps its own date
  activePageId = existingPageId(openPage ?? activePageId);

  const after = { doc, pageId: activePageId };
  if (merge) {
    undoStack.at(-1).after = after;
  } else {
    undoStack.push({ before, after });
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  }
  redoStack = [];
  lastCoalesce = { key: coalesce, at: now };

  emit('change', { reason, pageId, liveBlockId, info });
  if (activePageId !== previousActive) emit('active', { pageId: activePageId });
  emitHistory();
}

/** Move one step between stacks and show the page that step happened on. */
function travel(from, to, side) {
  const step = from.pop();
  if (!step) return false;
  to.push(step);
  const previousActive = activePageId;
  doc = stamped(step[side].doc);
  activePageId = existingPageId(step[side].pageId);
  lastCoalesce = { key: null, at: 0 };
  emit('change', { reason: 'history', pageId: null, liveBlockId: null });
  if (activePageId !== previousActive) emit('active', { pageId: activePageId });
  emitHistory();
  return true;
}

export const undo = () => travel(undoStack, redoStack, 'before');
export const redo = () => travel(redoStack, undoStack, 'after');

export function openPage(id) {
  if (id === activePageId || !getPage(id)) return;
  activePageId = id;
  lastCoalesce = { key: null, at: 0 };
  emit('active', { pageId: id });
}

export function setMode(next) {
  if (!MODES.includes(next) || next === mode) return;
  mode = next;
  emit('mode', { mode });
}

/** Replace some fields of a page. Its untouched blocks keep their identity, so they are not redrawn. */
export function patchPage(id, patch, options = {}) {
  if (!getPage(id)) return;
  commit(
    { ...doc, pages: doc.pages.map((page) => (page.id === id ? { ...page, ...patch } : page)) },
    { reason: 'page', pageId: id, ...options },
  );
}

/* ---------- Page actions ---------- */

export function addPage(overrides) {
  const page = createPage(overrides);
  commit({ ...doc, pages: [...doc.pages, page] }, { reason: 'add-page', openPage: page.id });
  return page.id;
}

export function renamePage(id, title, options = {}) {
  if (!getPage(id) || getPage(id).title === title) return;
  patchPage(id, { title }, { reason: 'rename-page', ...options });
}

export function setPaperStyle(id, paperStyle) {
  if (!PAPER_STYLES.includes(paperStyle) || getPage(id)?.paperStyle === paperStyle) return;
  patchPage(id, { paperStyle }, { reason: 'paper-style' });
}

export function duplicatePage(id) {
  const index = doc.pages.findIndex((page) => page.id === id);
  if (index < 0) return null;
  const copy = copyPage(doc.pages[index]);
  copy.title = `${copy.title || UNTITLED} (copy)`;
  commit({ ...doc, pages: doc.pages.toSpliced(index + 1, 0, copy) }, { reason: 'duplicate-page', openPage: copy.id });
  return copy.id;
}

/** Move a page so that it ends up at `toIndex` in the resulting list. */
export function movePage(id, toIndex) {
  const from = doc.pages.findIndex((page) => page.id === id);
  const to = Math.max(0, Math.min(doc.pages.length - 1, toIndex));
  if (from < 0 || from === to) return;
  const pages = doc.pages.toSpliced(from, 1);
  pages.splice(to, 0, doc.pages[from]);
  commit({ ...doc, pages }, { reason: 'move-page', pageId: id });
}

export function deletePage(id) {
  const index = doc.pages.findIndex((page) => page.id === id);
  if (index < 0) return;
  const pages = doc.pages.toSpliced(index, 1);
  const next = id === activePageId ? (pages[index] ?? pages[index - 1])?.id : activePageId;
  commit({ ...doc, pages }, { reason: 'delete-page', openPage: next });
}

/* ---------- Block actions ---------- */

/** `mutate` receives a private copy of the block and changes it in place. */
export function updateBlock(pageId, blockId, mutate, options = {}) {
  const page = getPage(pageId);
  if (!page?.blocks.some((block) => block.id === blockId)) return;
  const blocks = page.blocks.map((block) => {
    if (block.id !== blockId) return block;
    const draft = clone(block);
    mutate(draft);
    return draft;
  });
  patchPage(pageId, { blocks }, { reason: 'block', ...options });
}

export function insertBlock(pageId, block, index = Infinity) {
  const page = getPage(pageId);
  if (page) patchPage(pageId, { blocks: page.blocks.toSpliced(index, 0, block) }, { reason: 'add-block' });
}

/** Move a block so that it ends up at `toIndex` in the resulting list. */
export function moveBlock(pageId, blockId, toIndex) {
  const { blocks } = getPage(pageId);
  const from = blocks.findIndex((block) => block.id === blockId);
  const to = Math.max(0, Math.min(blocks.length - 1, toIndex));
  if (from < 0 || from === to) return;
  patchPage(pageId, { blocks: blocks.toSpliced(from, 1).toSpliced(to, 0, blocks[from]) }, { reason: 'move-block' });
}

/** Stickers attached to a block are copied and deleted along with it. */
export function duplicateBlock(pageId, blockId) {
  const { blocks, stickers } = getPage(pageId);
  const index = blocks.findIndex((block) => block.id === blockId);
  if (index < 0) return;
  const copy = { ...clone(blocks[index]), id: newId('blk') };
  const attached = stickers.filter((sticker) => sticker.blockId === blockId)
    .map((sticker) => ({ ...sticker, id: newId('stk'), blockId: copy.id }));
  patchPage(pageId, {
    blocks: blocks.toSpliced(index + 1, 0, copy),
    stickers: [...stickers, ...attached],
  }, { reason: 'add-block' });
}

export function deleteBlock(pageId, blockId) {
  const page = getPage(pageId);
  const blocks = page.blocks.filter((block) => block.id !== blockId);
  const stickers = page.stickers.filter((sticker) => sticker.blockId !== blockId);
  patchPage(pageId, { blocks, stickers }, {
    reason: 'delete-block', info: { stickers: page.stickers.length - stickers.length },
  });
}

/* ---------- Sticker actions ---------- */

/*
 * A sticker's x and y are page pixels, or, if it has a `blockId`, pixels from
 * that block's top left corner, so it travels with the block.
 */

/** Add a sticker, and its image if the journal does not hold that image yet. */
export function addSticker(pageId, sticker, assetId, asset) {
  const page = getPage(pageId);
  if (!page) return;
  const assets = Object.hasOwn(doc.assets, assetId) ? doc.assets : { ...doc.assets, [assetId]: asset };
  const pages = doc.pages.map((p) => (p === page ? { ...page, stickers: [...page.stickers, sticker] } : p));
  commit({ ...doc, assets, pages }, { reason: 'add-sticker', pageId });
}

export function replaceSticker(pageId, sticker, options = {}) {
  const stickers = getPage(pageId).stickers.map((s) => (s.id === sticker.id ? sticker : s));
  patchPage(pageId, { stickers }, { reason: 'sticker', ...options });
}

export function deleteSticker(pageId, id) {
  const stickers = getPage(pageId).stickers.filter((sticker) => sticker.id !== id);
  patchPage(pageId, { stickers }, { reason: 'delete-sticker' });
}

/** Remove an image from the library. Only for images no sticker uses. */
export function deleteAsset(id) {
  const { [id]: _removed, ...assets } = doc.assets;
  commit({ ...doc, assets }, { reason: 'delete-asset' });
}

/* ---------- Template actions ---------- */

export function saveTemplate(template) {
  commit({ ...doc, customTemplates: [...doc.customTemplates, template] }, { reason: 'save-template' });
}

export function deleteTemplate(id) {
  commit({ ...doc, customTemplates: doc.customTemplates.filter((template) => template.id !== id) }, { reason: 'delete-template' });
}

/* ---------- Journal actions ---------- */

export function setTheme(theme) {
  if (!THEMES.includes(theme) || doc.meta.theme === theme) return;
  commit({ ...doc, meta: { ...doc.meta, theme } }, { reason: 'theme' });
}

/** The user's own pen colours, see pen.js. */
export function setPenColors(penColors) {
  commit({ ...doc, meta: { ...doc.meta, penColors } }, { reason: 'pen-colors' });
}

export function setJournalTitle(title, options = {}) {
  if (doc.meta.title === title) return;
  commit({ ...doc, meta: { ...doc.meta, title } }, { reason: 'journal-title', ...options });
}

/** Swap in an imported journal. Recorded as a step, so a mistaken import can be undone. */
export function replaceJournal(nextDoc) {
  commit(nextDoc, { reason: 'import', openPage: nextDoc.pages[0]?.id });
}
