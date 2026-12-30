/**
 * ui_chrome.js: everything around the sheet. Page sidebar, block palette, sticker
 * library, mode toggle, toolbar, theme and paper pickers, import/export flow, dialogs and toasts.
 */
import {
  UNTITLED, on, getDoc, getPage, getActivePage, getActivePageId, undo, redo,
  openPage, addPage, renamePage, duplicatePage, movePage, deletePage,
  setPaperStyle, setTheme, setJournalTitle, replaceJournal, getMode, setMode, deleteAsset,
} from './state.js';
import { exportJournal, readJournalFile } from './storage.js';
import { canLinkFile, mountFileSync, saveToFile, unlinkFile } from './file_sync.js';
import { mountShortcuts } from './shortcuts.js';
import { mountReader, renderReader } from './reader.js';
import { mountFullscreen, toggleFullscreen } from './fullscreen.js';
import { install, mountInstall } from './install.js';
import { matchBrowserColor } from './pwa.js';
import { BLOCKS } from './block_registry.js';
import { addBlock, startPaletteDrag } from './page_engine.js';
import { placeSticker, startLibraryDrag, dropPoint } from './sticker_layer.js';
import { ACCEPTED_TYPES, BUILT_IN_STICKERS, isBuiltIn, usedAssetIds, assetIdFor, fileToAsset } from './sticker_assets.js';
import { mountTemplatePicker, openTemplatePicker, openSaveTemplate } from './template_picker.js';
import { el, icon, placePopover, trackDrag } from './dom.js';

const $ = (id) => document.getElementById(id);
const narrowScreen = window.matchMedia('(max-width: 860px)');

export function mountChrome() {
  mountActions();
  mountToolbar();
  mountPageList();
  mountPageMenu();
  mountModes();
  mountPalette();
  mountStickerLibrary();
  mountTemplatePicker({
    onPicked(template) {
      closeDrawer();
      if (template.blank) $('page-title').focus();
    },
    showToast: (message, undoable) => showToast(message, undoable ? { actionLabel: 'Undo', onAction: undoThisStep() } : {}),
  });
  mountDrawer();
  mountReader({ onOpen: closeDrawer });
  mountFullscreen();
  mountInstall();
  mountImport();
  mountFileActions();
  mountShortcuts({ save, undo, redo });

  on('change', renderChrome);
  on('change', ({ reason, info }) => {
    if (reason !== 'delete-block') return;
    const what = info.stickers ? `the block and ${count(info.stickers, 'sticker')} on it` : 'the block';
    showToast(`Deleted ${what}`, { actionLabel: 'Undo', onAction: undoThisStep() });
  });
  on('active', renderChrome);
  on('history', renderHistory);
  renderChrome();
}

/* ---------- Dialog and toast ---------- */

/** Ask a question or, without `cancelLabel`, show a message. Resolves to true if confirmed. */
export function showDialog({ title, body, okLabel, cancelLabel = null }) {
  const dialog = $('dialog');
  $('dialog-title').textContent = title;
  $('dialog-body').textContent = body;
  $('dialog-ok').textContent = okLabel;
  $('dialog-cancel').hidden = cancelLabel === null;
  $('dialog-cancel').textContent = cancelLabel ?? '';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

let toastTimer = 0;

/** `sticky` keeps the toast up until its button is used or another toast replaces it. */
export function showToast(message, { actionLabel = '', onAction = null, sticky = false } = {}) {
  const toast = $('toast');
  const action = $('toast-action');
  $('toast-text').textContent = message;
  action.hidden = !onAction;
  action.textContent = actionLabel;
  action.onclick = () => {
    toast.hidden = true;
    onAction?.();
  };
  // An open window makes everything outside it unreachable, so show the toast inside it.
  (document.querySelector('dialog[open]') ?? $('toast-region')).append(toast);
  toast.hidden = false;
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => { toast.hidden = true; }, 7000);
}

const SAVE_LABELS = {
  saved: 'Saved',
  saving: 'Saving…',
  error: 'Not saved',
  unavailable: 'Not saving',
};
let saveStatus = '';

export function setSaveStatus(status) {
  $('save-status').dataset.status = status;
  $('save-status').textContent = SAVE_LABELS[status];
  if (status !== saveStatus && status === 'error') {
    showToast('This browser could not save your last change. Export a copy to keep it.', {
      actionLabel: 'Export', onAction: runExport, sticky: true,
    });
  }
  if (status === 'unavailable') {
    showToast('This browser is not letting the journal save. Export before you close the tab.', {
      actionLabel: 'Export', onAction: runExport, sticky: true,
    });
  }
  saveStatus = status;
}

/* ---------- Rendering ---------- */

function renderChrome() {
  const { meta } = getDoc();
  document.documentElement.dataset.theme = meta.theme;
  document.title = meta.title || 'My Journal';
  setValue($('journal-title'), meta.title);
  checkRadio('theme-picker', meta.theme);

  const page = getActivePage();
  $('page-title').hidden = !page;
  $('mode-toggle').hidden = !page;
  $('paper-picker').hidden = !page;
  if (page) {
    setValue($('page-title'), page.title);
    checkRadio('paper-picker', page.paperStyle);
  }
  renderPageList();
  renderReader();
  matchBrowserColor();
}

function renderHistory({ canUndo, canRedo }) {
  $('undo-btn').disabled = !canUndo;
  $('redo-btn').disabled = !canRedo;
}

/** Assigning an unchanged value would move the caret, so only write differences. */
function setValue(input, value) {
  if (input.value !== value) input.value = value;
}

function checkRadio(pickerId, value) {
  const radio = $(pickerId).querySelector(`input[value="${value}"]`);
  if (radio) radio.checked = true;
}

/* ---------- Buttons and toolbar fields ---------- */

function runExport() {
  showToast(`Exported ${exportJournal()}`);
}

function mountActions() {
  const actions = {
    'new-page': () => openTemplatePicker(),
    'use-template': () => openTemplatePicker(getActivePageId()),
    undo,
    redo,
    export: runExport,
    save,
    unlink: () => {
      unlinkFile();
      showToast('Saving no longer goes to that file. The file itself is still there.');
    },
    import: () => $('import-file').click(),
    'show-blocks': showBlocks,
    'open-tools': () => setDrawer(true),
    'open-panel': openPanel,
    'close-panel': closePanel,
    'read-contents': () => setMode('write'),
    'read-stickers': () => setMode('sticker'),
    edit: () => setMode('layout'),
    fullscreen: toggleFullscreen,
    install: () => install({ exportFile: runExport }),
    'upload-stickers': () => $('sticker-files').click(),
  };
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) actions[button.dataset.action]?.();
  });
}

function mountToolbar() {
  $('page-title').addEventListener('input', (event) => {
    const id = getActivePageId();
    renamePage(id, event.target.value, { coalesce: `title:${id}` });
  });
  $('journal-title').addEventListener('input', (event) => {
    setJournalTitle(event.target.value, { coalesce: 'journal-title' });
  });
  for (const id of ['page-title', 'journal-title']) {
    $(id).addEventListener('keydown', (event) => {
      if (event.key === 'Enter') event.target.blur();
    });
  }
  $('theme-picker').addEventListener('change', (event) => setTheme(event.target.value));
  $('paper-picker').addEventListener('change', (event) => setPaperStyle(getActivePageId(), event.target.value));
}

/* ---------- Page list ---------- */

let renamingId = null;
let listSignature = '';

function renderPageList({ force = false } = {}) {
  const activeId = getActivePageId();
  const { pages } = getDoc();
  if (renamingId && !getPage(renamingId)) renamingId = null;

  // Called on every keystroke, so skip the rebuild unless the list shows a difference.
  const signature = JSON.stringify([activeId, renamingId, pages.map((p) => [p.id, p.title, p.category, p.paperStyle])]);
  if (signature === listSignature && !force) return;
  listSignature = signature;

  const list = $('page-list');
  const focused = list.contains(document.activeElement) ? document.activeElement : null;
  const focusedId = focused?.closest('.page-item')?.dataset.id;
  const focusedClass = focused?.matches('.page-menu-btn') ? '.page-menu-btn' : '.page-open';
  const scrollTop = list.scrollTop;

  list.replaceChildren(...pages.map((page) => renderPageItem(page, page.id === activeId)));
  list.scrollTop = scrollTop;
  if (focusedId && focusedId !== renamingId) focusItem(focusedId, focusedClass);
}

function renderPageItem(page, isActive) {
  const item = $('page-item-template').content.firstElementChild.cloneNode(true);
  item.dataset.id = page.id;
  item.classList.toggle('is-active', isActive);

  const open = item.querySelector('.page-open');
  if (isActive) open.setAttribute('aria-current', 'page');
  item.querySelector('.page-thumb').dataset.paper = page.paperStyle;
  const name = item.querySelector('.page-name');
  name.textContent = page.title || UNTITLED;
  name.classList.toggle('is-untitled', !page.title);
  item.querySelector('.page-category').textContent = page.category;
  item.querySelector('.page-menu-btn').setAttribute('aria-label', `Actions for ${page.title || UNTITLED}`);

  if (page.id === renamingId) open.replaceWith(createRenameField(page));
  return item;
}

function itemElement(id) {
  return $('page-list').querySelector(`[data-id="${CSS.escape(id)}"]`);
}

function focusItem(id, selector = '.page-open') {
  itemElement(id)?.querySelector(selector)?.focus();
}

function startRename(id) {
  renamingId = id;
  renderPageList();
  const input = itemElement(id).querySelector('.page-rename');
  input.focus();
  input.select();
}

function createRenameField(page) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'page-rename';
  input.value = page.title;
  input.maxLength = 200;
  input.placeholder = UNTITLED;
  input.setAttribute('aria-label', 'Page title');

  const finish = (save, refocus) => {
    if (renamingId !== page.id) return; // removing the field also fires blur
    renamingId = null;
    if (save) renamePage(page.id, input.value.trim());
    renderPageList();
    if (refocus) focusItem(page.id);
  };
  input.addEventListener('blur', () => finish(true, false));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') finish(true, true);
    if (event.key === 'Escape') finish(false, true);
    event.stopPropagation();
  });
  return input;
}

function removePage(id) {
  const name = getPage(id).title || UNTITLED;
  deletePage(id);
  showToast(`Deleted “${name}”`, { actionLabel: 'Undo', onAction: undoThisStep() });
  if (getActivePageId()) focusItem(getActivePageId());
}

/** For a toast's Undo button: it must only ever undo the step the toast is about. */
function undoThisStep() {
  const docAfterStep = getDoc();
  return () => {
    if (getDoc() === docAfterStep) undo();
    else showToast('You have made other changes since. Use Undo to step back.');
  };
}

function mountPageList() {
  const list = $('page-list');
  list.addEventListener('click', (event) => {
    const item = event.target.closest('.page-item');
    if (!item) return;
    if (event.target.closest('.page-menu-btn')) {
      showPageMenu(item.dataset.id, event.target.closest('.page-menu-btn'));
    } else if (event.target.closest('.page-open')) {
      openPage(item.dataset.id);
      closeDrawer();
    }
  });
  list.addEventListener('dblclick', (event) => {
    const item = event.target.closest('.page-open')?.closest('.page-item');
    if (item) startRename(item.dataset.id);
  });
  list.addEventListener('keydown', (event) => {
    const item = event.target.closest('.page-open')?.closest('.page-item');
    if (!item) return;
    if (event.key === 'F2') startRename(item.dataset.id);
    if (event.key === 'Delete') removePage(item.dataset.id);
  });
  mountReorder(list);
}

/* ---------- Drag to reorder ---------- */

/**
 * Mouse and pen drag from anywhere on the row. Touch drags from the grip only,
 * so a swipe over the list still scrolls it.
 */
function mountReorder(list) {
  list.addEventListener('pointerdown', (event) => {
    const item = event.target.closest('.page-item');
    if (!item || event.button !== 0 || renamingId) return;
    if (event.target.closest('.page-menu-btn')) return;
    if (event.pointerType === 'touch' && !event.target.closest('.page-grip')) return;
    dragPage(list, item, event);
  });
}

function dragPage(list, item, event) {
  const { id } = item.dataset;
  const startY = event.clientY + list.scrollTop;
  const line = el('li', { class: 'drop-line', 'aria-hidden': 'true' });
  const rows = [...list.querySelectorAll('.page-item')];
  let slot = 0; // insertion point among the current rows

  trackDrag(event, {
    scroller: list,
    onStart() {
      list.classList.add('is-reordering');
      item.classList.add('is-dragging');
      list.append(line);
    },
    onFrame({ y }) {
      item.style.transform = `translateY(${y + list.scrollTop - startY}px)`;
      // offsetTop ignores the transform, so the dragged row keeps its original slot.
      const listY = y - list.getBoundingClientRect().top + list.scrollTop;
      slot = rows.filter((row) => row.offsetTop + row.offsetHeight / 2 < listY).length;
      const last = rows.at(-1);
      line.style.top = `${slot < rows.length ? rows[slot].offsetTop : last.offsetTop + last.offsetHeight}px`;
    },
    onEnd(dropped) {
      list.classList.remove('is-reordering');
      renderPageList({ force: true });
      if (!dropped) return;
      const from = rows.indexOf(item);
      movePage(id, slot > from ? slot - 1 : slot);
    },
  });
}

/* ---------- Page menu ---------- */

let menuPageId = null;

function showPageMenu(id, anchor) {
  const menu = $('page-menu');
  menuPageId = id;
  const { pages } = getDoc();
  menu.querySelector('[data-command="up"]').disabled = pages[0].id === id;
  menu.querySelector('[data-command="down"]').disabled = pages.at(-1).id === id;

  menu.showPopover();
  placePopover(menu, anchor);
  menu.querySelector('button').focus();
}

function mountPageMenu() {
  const menu = $('page-menu');
  const commands = {
    rename: startRename,
    duplicate: (id) => focusItem(duplicatePage(id)),
    template: openSaveTemplate,
    print: (id) => {
      openPage(id);
      closeDrawer();
      window.print();
    },
    up: (id) => shiftPage(id, -1),
    down: (id) => shiftPage(id, 1),
    delete: removePage,
  };
  menu.addEventListener('click', (event) => {
    const command = event.target.closest('[data-command]')?.dataset.command;
    if (!command) return;
    menu.hidePopover();
    if (getPage(menuPageId)) commands[command](menuPageId);
  });
  menu.addEventListener('keydown', (event) => {
    const items = [...menu.querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Tab') menu.hidePopover();
    if (!step) return;
    event.preventDefault();
    items.at((index + step) % items.length).focus();
  });
}

function shiftPage(id, step) {
  movePage(id, getDoc().pages.findIndex((page) => page.id === id) + step);
  focusItem(id, '.page-menu-btn');
}

/* ---------- Modes and block palette ---------- */

const PANELS = ['pages', 'blocks', 'stickers'];

/** The sidebar panel that goes with each mode, and the button that opens it on narrow screens. */
const MODE_TOOLS = {
  write: null,
  layout: { panel: 'blocks', addLabel: 'Add block' },
  sticker: { panel: 'stickers', addLabel: 'Add sticker' },
};

function mountModes() {
  $('mode-toggle').addEventListener('change', (event) => setMode(event.target.value));
  for (const panel of PANELS) $(`tab-${panel}`).addEventListener('click', () => showPanel(panel));
  $('sidebar').querySelector('.sidebar-tabs').addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const other = event.target.id === 'tab-pages' ? MODE_TOOLS[getMode()].panel : 'pages';
    showPanel(other);
    $(`tab-${other}`).focus();
  });
  on('mode', renderMode);
  renderMode();
}

/**
 * There are two views. 'read' is only the page, with a side panel that starts
 * hidden; 'edit' is the full interface. Write Mode reads and Layout Mode edits.
 * Stickers can be placed in both, so that mode stays in the view it came from.
 */
let view = 'read';

export const isReading = () => view === 'read';

function renderView(mode) {
  const next = { write: 'read', layout: 'edit' }[mode] ?? view;
  if (next !== view) setDrawer(false);
  view = next;
  document.body.dataset.view = view;
  matchBrowserColor();
}

/** Each mode brings its own tools into the sidebar. */
function renderMode() {
  const mode = getMode();
  renderView(mode);
  renderReader();
  const tools = MODE_TOOLS[mode];
  checkRadio('mode-toggle', mode);
  $('sidebar').querySelector('.sidebar-tabs').hidden = !tools;
  for (const panel of ['blocks', 'stickers']) $(`tab-${panel}`).hidden = tools?.panel !== panel;
  $('narrow-add').hidden = !tools;
  $('narrow-add').querySelector('span').textContent = tools?.addLabel ?? '';
  showPanel(tools?.panel ?? 'pages');
}

function showPanel(name) {
  for (const panel of PANELS) {
    $(`panel-${panel}`).hidden = panel !== name;
    $(`tab-${panel}`).setAttribute('aria-selected', String(panel === name));
    $(`tab-${panel}`).tabIndex = panel === name ? 0 : -1;
  }
}

function showBlocks() {
  setMode('layout');
  showPanel('blocks');
  if (narrowScreen.matches) setDrawer(true);
  $('palette').querySelector('button').focus();
}

function mountPalette() {
  const palette = $('palette');
  palette.append(...Object.entries(BLOCKS).map(([type, { label, hint, icon: name }]) => el('button', {
    type: 'button',
    class: 'palette-item',
    'data-type': type,
    onclick: () => {
      if (!getActivePage()) addPage();
      addBlock(type);
      closeDrawer();
    },
  }, icon(name), el('span', {}, el('span', { class: 'palette-label' }, label), el('span', { class: 'palette-hint' }, hint)))));

  palette.addEventListener('pointerdown', (event) => {
    const item = event.target.closest('.palette-item');
    // On touch a swipe scrolls the palette, and on narrow screens it covers the page.
    if (!item || event.button !== 0 || event.pointerType === 'touch' || narrowScreen.matches) return;
    startPaletteDrag(event, item.dataset.type);
  });
}

/* ---------- Sticker library ---------- */

let libraryAssets = null; // what the library was last drawn from
let libraryUsed = '';

function mountStickerLibrary() {
  const library = $('sticker-library');
  const findImage = (id) => getDoc().assets[id] ?? BUILT_IN_STICKERS.find((sticker) => sticker.id === id)?.asset;

  library.addEventListener('click', (event) => {
    const remove = event.target.closest('.library-remove');
    if (remove) {
      deleteAsset(remove.dataset.asset);
      return;
    }
    const item = event.target.closest('.library-item');
    if (!item || !needPage()) return;
    placeSticker(item.dataset.asset, findImage(item.dataset.asset));
    closeDrawer();
  });
  library.addEventListener('pointerdown', (event) => {
    const item = event.target.closest('.library-item');
    if (!item || event.button !== 0 || event.pointerType === 'touch' || narrowScreen.matches || !getActivePage()) return;
    startLibraryDrag(event, item.dataset.asset, findImage(item.dataset.asset));
  });

  const input = $('sticker-files');
  input.accept = ACCEPTED_TYPES;
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    addImageFiles(files);
  });

  // Without this, dropping a file would make the browser leave the journal to show it.
  const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
  window.addEventListener('dragover', (event) => { if (hasFiles(event)) event.preventDefault(); });
  window.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    addImageFiles([...event.dataTransfer.files], dropPoint(event));
  });

  on('change', renderLibrary);
  renderLibrary();
}

/** Stickers need a page to go on. */
function needPage() {
  if (getActivePage()) return true;
  showToast('Add a page first, then place stickers on it.');
  return false;
}

async function addImageFiles(files, point = null) {
  if (!files.length || !needPage()) return;
  if (isReading()) setMode('layout'); // new images are added in the full interface
  const failed = [];
  let placed = 0;
  for (const file of files) {
    try {
      const asset = await fileToAsset(file);
      const at = point && { x: point.x + placed * 24, y: point.y + placed * 24 };
      placeSticker(assetIdFor(getDoc().assets, asset), asset, at);
      placed += 1;
    } catch (error) {
      console.info(`Could not read ${file.name}:`, error);
      failed.push(file.name);
    }
  }
  if (placed) closeDrawer();
  if (failed.length) showToast(`Could not add ${failed.join(', ')}. Use a PNG, JPG, WebP or SVG image.`);
}

function renderLibrary() {
  const doc = getDoc();
  const used = usedAssetIds(doc);
  const usedKey = [...used].sort().join();
  if (doc.assets === libraryAssets && usedKey === libraryUsed) return;
  libraryAssets = doc.assets;
  libraryUsed = usedKey;

  const item = (id, { name, dataUrl }, removable = false) => el('div', { class: 'library-cell' },
    el('button', { type: 'button', class: 'library-item', 'data-asset': id, title: name, 'aria-label': `Add ${name}` },
      el('img', { src: dataUrl, alt: '', draggable: 'false', loading: 'lazy' })),
    removable && el('button', {
      type: 'button', class: 'library-remove', 'data-asset': id, title: 'Remove from library', 'aria-label': `Remove ${name} from library`,
    }, icon('close')));

  const uploads = Object.entries(doc.assets).filter(([id]) => !isBuiltIn(id));
  $('sticker-library').replaceChildren(...[
    uploads.length > 0 && el('h3', {}, 'My images'),
    uploads.length > 0 && el('div', { class: 'library-grid' },
      uploads.map(([id, asset]) => item(id, { name: 'image', ...asset }, !used.has(id)))),
    uploads.some(([id]) => !used.has(id)) && el('p', { class: 'library-note' }, 'Images not used on any page are left out when you export.'),
    el('h3', {}, 'Starter stickers'),
    el('div', { class: 'library-grid' }, BUILT_IN_STICKERS.map(({ id, asset }) => item(id, asset))),
  ].filter(Boolean));
}

/* ---------- Sidebar drawer (narrow screens) ---------- */

/** On wide screens this only matters while reading: the full interface always shows its sidebar there. */
function setDrawer(open) {
  $('sidebar').classList.toggle('is-open', open);
  $('scrim').classList.toggle('is-open', open);
  $('app').classList.toggle('has-panel', open);
  $('sidebar-toggle').setAttribute('aria-expanded', String(open));
  $('reader-open').setAttribute('aria-expanded', String(open));
}

/** After a choice in the sidebar: on narrow screens it covers the page, so get it out of the way. */
function closeDrawer() {
  if (narrowScreen.matches) setDrawer(false);
}

function openPanel() {
  setDrawer(true);
  $('contents-list').querySelector('[aria-current]')?.focus();
}

/** Hiding the panel in Write Mode goes back to writing, also from its stickers. */
function closePanel() {
  setDrawer(false);
  if (isReading()) {
    setMode('write');
    $('reader-open').focus();
  } else {
    $('sidebar-toggle').focus();
  }
}

function mountDrawer() {
  $('sidebar-toggle').addEventListener('click', () => {
    setDrawer(true);
    focusItem(getActivePageId() ?? '');
  });
  $('scrim').addEventListener('click', closePanel);
  $('sidebar').addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (isReading() || narrowScreen.matches)) closePanel();
  });
  narrowScreen.addEventListener('change', () => setDrawer(false));
}

/* ---------- Saving to a file ---------- */

async function save() {
  const { status, name } = await saveToFile({
    confirmOverwrite: (file) => showDialog({
      title: `Replace the changes in ${file}?`,
      body: 'Something else changed this file since you last saved here, perhaps this journal on another computer.\n\nTo keep those changes, cancel and import the file first.',
      okLabel: 'Replace file',
      cancelLabel: 'Cancel',
    }),
  });
  if (status === 'saved') showToast(`Saved to ${name}`);
  if (status === 'downloaded') showToast(`Exported ${name}`);
  if (status === 'denied') showToast(`The browser was not allowed to save to ${name}.`, { actionLabel: 'Export instead', onAction: runExport });
  if (status === 'failed') showToast(`Could not save to ${name ?? 'that file'}.`, { actionLabel: 'Export instead', onAction: runExport });
}

function mountFileActions() {
  $('file-link').hidden = !canLinkFile;
  mountFileSync({
    onChange(link) {
      $('save-label').textContent = link ? `Save to ${link.name}` : 'Save to a file…';
      $('unlink-btn').hidden = !link;
      $('file-state').hidden = !link;
      $('file-state').textContent = link?.upToDate ? 'The file is up to date' : 'The file is missing your latest changes';
    },
  });
}

/* ---------- Import ---------- */

const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function describe(journal) {
  const images = Object.keys(journal.assets).length;
  const parts = [count(journal.pages.length, 'page')];
  if (images) parts.push(count(images, 'image'));
  return `“${journal.meta.title || 'My Journal'}” (${parts.join(', ')})`;
}

function mountImport() {
  const input = $('import-file');
  input.addEventListener('change', async () => {
    const [file] = input.files;
    input.value = ''; // so picking the same file again still fires
    if (!file) return;

    const result = await readJournalFile(file);
    if (!result.ok) {
      const shown = result.errors.slice(0, 5);
      if (result.errors.length > shown.length) shown.push(`And ${count(result.errors.length - shown.length, 'more problem')}.`);
      await showDialog({
        title: 'This file can’t be imported',
        body: `${file.name}\n\n${shown.join('\n')}\n\nYour current journal has not changed.`,
        okLabel: 'Close',
      });
      return;
    }

    const confirmed = await showDialog({
      title: 'Replace your current journal?',
      body: `${describe(getDoc())} will be replaced by ${describe(result.journal)} from ${file.name}.\n\nExport first if you want to keep a copy.`,
      okLabel: 'Replace journal',
      cancelLabel: 'Cancel',
    });
    if (!confirmed) return;
    replaceJournal(result.journal);
    closeDrawer();
    showToast(`Imported ${describe(result.journal)}`);
  });
}
