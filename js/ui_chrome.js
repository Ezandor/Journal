/**
 * ui_chrome.js: everything around the sheet. Page sidebar, toolbar, theme and
 * paper pickers, import/export flow, dialogs and toasts.
 * The template picker, block palette and mode toggle join in later phases.
 */
import {
  UNTITLED, on, getDoc, getPage, getActivePage, getActivePageId, undo, redo,
  openPage, addPage, renamePage, duplicatePage, movePage, deletePage,
  setPaperStyle, setTheme, setJournalTitle, replaceJournal,
} from './state.js';
import { exportJournal, readJournalFile } from './storage.js';

const $ = (id) => document.getElementById(id);
const narrowScreen = window.matchMedia('(max-width: 860px)');

export function mountChrome() {
  mountActions();
  mountToolbar();
  mountPageList();
  mountPageMenu();
  mountDrawer();
  mountImport();

  on('change', renderChrome);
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
  $('paper-picker').hidden = !page;
  if (page) {
    setValue($('page-title'), page.title);
    checkRadio('paper-picker', page.paperStyle);
  }
  renderPageList();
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

function newPage() {
  addPage();
  closeDrawer();
  $('page-title').focus();
}

function mountActions() {
  const actions = {
    'new-page': newPage,
    undo,
    redo,
    export: runExport,
    import: () => $('import-file').click(),
  };
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) actions[button.dataset.action]?.();
  });
}

function mountToolbar() {
  $('page-title').addEventListener('input', (event) => {
    const id = getActivePageId();
    renamePage(id, event.target.value, { coalesce: `title:${id}`, live: true });
  });
  $('journal-title').addEventListener('input', (event) => {
    setJournalTitle(event.target.value, { coalesce: 'journal-title', live: true });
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
  showToast(`Deleted “${name}”`, { actionLabel: 'Undo', onAction: undoDelete(id) });
  if (getActivePageId()) focusItem(getActivePageId());
}

/** The toast stays up while other edits happen, so step back only if this page is still gone. */
function undoDelete(id) {
  const docAfterDelete = getDoc();
  return () => {
    if (getDoc() === docAfterDelete) undo();
    else if (!getPage(id)) showToast('You have made other changes since. Use Undo in the toolbar to step back.');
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

const DRAG_THRESHOLD = 5;
const EDGE_ZONE = 36;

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
    trackDrag(list, item, event);
  });
}

function trackDrag(list, item, startEvent) {
  const { id } = item.dataset;
  const startY = startEvent.clientY;
  const startScroll = list.scrollTop;
  const line = document.createElement('li');
  line.className = 'drop-line';
  line.setAttribute('aria-hidden', 'true');

  let dragging = false;
  let pointerY = startY;
  let slot = null; // insertion point among the current rows
  let frameId = 0;

  const rows = () => [...list.querySelectorAll('.page-item')];

  const update = () => {
    const bounds = list.getBoundingClientRect();
    if (pointerY < bounds.top + EDGE_ZONE) list.scrollTop -= 8;
    if (pointerY > bounds.bottom - EDGE_ZONE) list.scrollTop += 8;

    item.style.transform = `translateY(${pointerY - startY + list.scrollTop - startScroll}px)`;
    // offsetTop ignores the transform, so the dragged row keeps its original slot.
    const y = pointerY - bounds.top + list.scrollTop;
    const all = rows();
    slot = all.filter((row) => row.offsetTop + row.offsetHeight / 2 < y).length;
    const last = all.at(-1);
    line.style.top = `${slot < all.length ? all[slot].offsetTop : last.offsetTop + last.offsetHeight}px`;
    frameId = requestAnimationFrame(update);
  };

  const move = (event) => {
    if (event.pointerId !== startEvent.pointerId) return;
    pointerY = event.clientY;
    if (dragging || Math.abs(pointerY - startY) < DRAG_THRESHOLD) return;
    dragging = true;
    list.classList.add('is-reordering');
    item.classList.add('is-dragging');
    list.append(line);
    update();
  };

  const end = (commitMove) => {
    controller.abort();
    if (!dragging) return;
    cancelAnimationFrame(frameId);
    // The click that follows a drag must not open the page.
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    list.classList.remove('is-reordering');
    renderPageList({ force: true });
    if (!commitMove) return;
    const from = getDoc().pages.findIndex((page) => page.id === id);
    movePage(id, slot > from ? slot - 1 : slot);
  };

  const controller = new AbortController();
  const options = { signal: controller.signal };
  window.addEventListener('pointermove', move, options);
  window.addEventListener('pointerup', (event) => { if (event.pointerId === startEvent.pointerId) end(true); }, options);
  window.addEventListener('pointercancel', () => end(false), options);
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') end(false); }, options);
}

function swallow(event) {
  event.preventDefault();
  event.stopPropagation();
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
  const rect = anchor.getBoundingClientRect();
  const left = Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8);
  const below = rect.bottom + 4;
  const fits = below + menu.offsetHeight < window.innerHeight - 8;
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${fits ? below : Math.max(8, rect.top - menu.offsetHeight - 4)}px`;
  menu.querySelector('button').focus();
}

function mountPageMenu() {
  const menu = $('page-menu');
  const commands = {
    rename: startRename,
    duplicate: (id) => focusItem(duplicatePage(id)),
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

/* ---------- Sidebar drawer (narrow screens) ---------- */

function setDrawer(open) {
  $('sidebar').classList.toggle('is-open', open);
  $('scrim').classList.toggle('is-open', open);
  $('sidebar-toggle').setAttribute('aria-expanded', String(open));
}

function closeDrawer() {
  setDrawer(false);
}

function mountDrawer() {
  $('sidebar-toggle').addEventListener('click', () => {
    setDrawer(true);
    focusItem(getActivePageId() ?? '');
  });
  $('scrim').addEventListener('click', closeDrawer);
  $('sidebar').addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !narrowScreen.matches) return;
    closeDrawer();
    $('sidebar-toggle').focus();
  });
  narrowScreen.addEventListener('change', closeDrawer);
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
