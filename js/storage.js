/**
 * storage.js: IndexedDB auto-save, JSON export/import and schema validation.
 *
 * IndexedDB layout (database "modular-journal", store "kv"):
 *   journal   the document without its assets
 *   assets    the asset dictionary, rewritten only when an image changes
 *   session   { activePageId }, which is per-device and not part of the file
 *   recovery  a stored journal that could not be read, kept so nothing is lost
 *   file      the file Ctrl+S saves to, see file_sync.js
 */
import { withoutUnusedAssets } from './sticker_assets.js';
import {
  SCHEMA_VERSION, THEMES, PAPER_STYLES, COL_SPANS,
  clone, newId, on, getDoc, getActivePageId, initStore,
} from './state.js';

const DB_NAME = 'modular-journal';
const STORE = 'kv';
const SAVE_DELAY = 500;
const SAVE_MAX_WAIT = 4000; // non-stop typing still reaches disk

/* ---------- IndexedDB ---------- */

let db = null;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

function readAll(keys) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const requests = keys.map((key) => tx.objectStore(STORE).get(key));
    tx.oncomplete = () => resolve(requests.map((request) => request.result));
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** Write several keys in one transaction: either all of them land or none do. */
function writeAll(entries) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    for (const [key, value] of Object.entries(entries)) tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** For small settings that belong to this browser, not to the journal. */
export async function readKey(key) {
  return (await readAll([key]))[0];
}

export async function writeKey(key, value) {
  await writeAll({ [key]: value });
}

/* ---------- Load and auto-save ---------- */

let savedDoc = null;    // the document object that is on disk
let savedAssets = null; // the assets object that is on disk
let firstDirtyAt = 0;
let timer = 0;
let lastSaveFailed = false;
let onStatus = () => {};
let channel = null;

const isDirty = () => db !== null && getDoc() !== savedDoc;

async function readJournal() {
  const [journal, assets, session] = await readAll(['journal', 'assets', 'session']);
  return { raw: journal ? { ...journal, assets: assets ?? {} } : null, session };
}

/**
 * Load the stored journal and start auto-saving.
 * Returns { status } where status is:
 *   'loaded'       the stored journal is open
 *   'empty'        first run, the default journal is open
 *   'recovered'    the stored journal was unreadable; it is kept in `raw`
 *   'unavailable'  the browser gives no storage; nothing will be auto-saved
 */
export async function startStorage({ onSaveStatus }) {
  onStatus = onSaveStatus;
  let stored;
  try {
    db = await openDb();
    stored = await readJournal();
  } catch (error) {
    // Never auto-save after a failed read: that would overwrite good data.
    console.warn('Journal storage is unavailable:', error);
    db = null;
    onStatus('unavailable');
    return { status: 'unavailable' };
  }

  let status = 'empty';
  let raw = null;
  if (stored.raw) {
    const result = validateJournal(stored.raw);
    if (result.ok) {
      status = 'loaded';
      savedDoc = result.journal;
      savedAssets = result.journal.assets;
      initStore(result.journal, stored.session?.activePageId);
    } else {
      status = 'recovered';
      raw = stored.raw;
      await writeAll({ recovery: raw });
    }
  }

  on('change', scheduleSave);
  on('active', saveSession);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  window.addEventListener('pagehide', flushSave);
  window.addEventListener('beforeunload', (event) => {
    if (!isDirty()) return;
    flushSave();
    if (lastSaveFailed) event.preventDefault();
  });
  listenToOtherTabs();
  onStatus('saved');
  return { status, raw };
}

function scheduleSave() {
  if (!isDirty()) return;
  onStatus('saving');
  const now = Date.now();
  firstDirtyAt ||= now;
  clearTimeout(timer);
  timer = setTimeout(flushSave, Math.max(0, Math.min(SAVE_DELAY, firstDirtyAt + SAVE_MAX_WAIT - now)));
}

export async function flushSave() {
  clearTimeout(timer);
  if (!isDirty()) return;
  firstDirtyAt = 0;
  const doc = getDoc();
  const { assets, ...journal } = doc;
  const entries = { journal, session: { activePageId: getActivePageId() } };
  if (assets !== savedAssets) entries.assets = assets;
  try {
    await writeAll(entries);
    if (savedDoc === null) navigator.storage?.persist?.().catch(() => {});
    savedDoc = doc;
    savedAssets = assets;
    lastSaveFailed = false;
    channel?.postMessage('saved');
    if (!isDirty()) onStatus('saved');
  } catch (error) {
    console.error('Auto-save failed:', error);
    lastSaveFailed = true;
    onStatus('error');
  }
}

function saveSession({ pageId }) {
  if (db) writeAll({ session: { activePageId: pageId } }).catch(() => {});
}

/**
 * Two tabs share one stored journal. When another tab saves, pick up its
 * version, otherwise this tab's next save would silently undo that work.
 */
function listenToOtherTabs() {
  if (!('BroadcastChannel' in window)) return;
  channel = new BroadcastChannel(DB_NAME);
  channel.onmessage = async () => {
    if (isDirty()) return;
    try {
      const { raw } = await readJournal();
      const result = raw && validateJournal(raw);
      if (!result?.ok || isDirty()) return;
      savedDoc = result.journal;
      savedAssets = result.journal.assets;
      initStore(result.journal, getActivePageId());
    } catch (error) {
      console.warn('Could not sync with the other tab:', error);
    }
  };
}

/* ---------- Schema validation ---------- */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, fallback) => (typeof value === 'string' ? value : fallback);
const number = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

/**
 * Check an untrusted journal and return a clean copy.
 *
 * Problems that would lose or misread content are errors and reject the file.
 * Missing optional fields get defaults. Fields and block types this version
 * does not know are kept, so a round trip never strips data.
 *
 * Returns { ok: true, journal } or { ok: false, errors: string[] }.
 */
export function validateJournal(input) {
  const errors = [];
  if (!isObject(input) || !('schemaVersion' in input) || !('pages' in input)) {
    return { ok: false, errors: ['This is not a journal file.'] };
  }
  if (!Number.isInteger(input.schemaVersion) || input.schemaVersion < 1) {
    return { ok: false, errors: ['The schemaVersion is not valid.'] };
  }
  if (input.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, errors: ['This file was made with a newer version of the app.'] };
  }

  const data = clone(input);
  const list = (value, where) => {
    if (value === undefined) return [];
    if (Array.isArray(value)) return value;
    errors.push(`${where} should be a list.`);
    return [];
  };

  // Ids must be unique, because every edit looks its target up by id.
  const seen = new Set();
  const uniqueId = (id, prefix) => {
    const result = typeof id === 'string' && id && !seen.has(id) ? id : newId(prefix);
    seen.add(result);
    return result;
  };

  const checkBlock = (block, where) => {
    if (!isObject(block) || typeof block.type !== 'string') {
      errors.push(`${where} has no type.`);
      return block;
    }
    return {
      ...block,
      id: uniqueId(block.id, 'blk'),
      colSpan: oneOf(block.colSpan, COL_SPANS, 12),
      title: text(block.title, ''),
      config: isObject(block.config) ? block.config : {},
      data: isObject(block.data) ? block.data : {},
    };
  };

  const checkSticker = (sticker, where, blockIds) => {
    if (!isObject(sticker) || typeof sticker.assetId !== 'string') {
      errors.push(`${where} has no image.`);
      return sticker;
    }
    if (!Number.isFinite(sticker.x) || !Number.isFinite(sticker.y)) {
      errors.push(`${where} has no position.`);
    }
    if (!(sticker.width > 0) || !(sticker.height > 0)) errors.push(`${where} has no size.`);
    const { blockId, ...rest } = sticker;
    return {
      ...rest,
      ...(blockIds.has(blockId) && { blockId: blockIds.get(blockId) }),
      id: uniqueId(sticker.id, 'stk'),
      rotation: number(sticker.rotation, 0),
      zIndex: number(sticker.zIndex, 1),
      opacity: Math.min(1, Math.max(0, number(sticker.opacity, 1))),
      flipX: sticker.flipX === true,
    };
  };

  const checkPage = (page, where) => {
    if (!isObject(page)) {
      errors.push(`${where} is not a page.`);
      return page;
    }
    const id = uniqueId(page.id, 'pg');
    const blocks = list(page.blocks, `${where}: blocks`).map((b, i) => checkBlock(b, `${where}, block ${i + 1}`));
    // Stickers name the block they sit on, so follow any id that had to change.
    const blockIds = new Map(blocks.map((block, i) => [page.blocks[i]?.id, block?.id]));
    return {
      ...page,
      id,
      title: text(page.title, ''),
      category: text(page.category, 'Notes'),
      paperStyle: oneOf(page.paperStyle, PAPER_STYLES, 'blank'),
      blocks,
      stickers: list(page.stickers, `${where}: stickers`).map((s, i) => checkSticker(s, `${where}, sticker ${i + 1}`, blockIds)),
    };
  };

  const assets = data.assets ?? {};
  if (!isObject(assets)) {
    errors.push('assets should be a dictionary.');
  } else {
    for (const [id, asset] of Object.entries(assets)) {
      // Only inline images: an imported file must not make the app fetch a remote URL.
      if (!isObject(asset) || !/^data:image\//i.test(asset.dataUrl)) {
        errors.push(`Image "${id}" is not an embedded image.`);
      }
    }
  }

  const meta = isObject(data.meta) ? data.meta : {};
  const { schemaVersion, meta: _m, assets: _a, customTemplates: _c, pages: _p, ...unknown } = data;
  const journal = { // fixed key order, so exporting the same journal gives the same file
    schemaVersion,
    meta: {
      ...meta,
      title: text(meta.title, 'My Journal'),
      theme: oneOf(meta.theme, THEMES, 'lavender'),
      updatedAt: text(meta.updatedAt, new Date().toISOString()),
    },
    assets,
    // A custom template is a saved page, so the same rules apply.
    customTemplates: list(data.customTemplates, 'customTemplates').map((page, i) => checkPage(page, `Template ${i + 1}`)),
    pages: list(data.pages, 'pages').map((page, i) => checkPage(page, `Page ${i + 1}`)),
    ...unknown,
  };
  return errors.length ? { ok: false, errors } : { ok: true, journal };
}

/* ---------- JSON export and import ---------- */

export const serializeJournal = (doc) => JSON.stringify(doc, null, 2);

export function exportFileName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `journal-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

export function downloadJson(content, fileName) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** What goes into a journal file: everything except uploaded images that no page uses. */
export const journalFileContent = (doc) => serializeJournal(withoutUnusedAssets(doc));

export function exportJournal() {
  const fileName = exportFileName();
  downloadJson(journalFileContent(getDoc()), fileName);
  return fileName;
}

/** Read and check a picked file. The caller confirms before replacing anything. */
export async function readJournalFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return { ok: false, errors: ['The file is not valid JSON.'] };
  }
  return validateJournal(data);
}
