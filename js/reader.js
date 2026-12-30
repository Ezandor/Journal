/** reader.js: the side panel of Write Mode. A contents page, or the sticker library to place stickers from. */
import { UNTITLED, getDoc, getActivePageId, getMode, openPage } from './state.js';
import { el } from './dom.js';

const $ = (id) => document.getElementById(id);

let signature = '';

/** `onOpen` runs after a page was chosen. */
export function mountReader({ onOpen }) {
  $('contents-list').addEventListener('click', (event) => {
    const entry = event.target.closest('[data-id]');
    if (!entry) return;
    openPage(entry.dataset.id);
    onOpen();
  });
}

export function renderReader() {
  const placing = getMode() === 'sticker';
  $('contents').hidden = placing;
  $('reader-done').hidden = !placing;
  const [contents, stickers] = $('reader-tabs').children;
  contents.setAttribute('aria-pressed', String(!placing));
  stickers.setAttribute('aria-pressed', String(placing));
  renderContents();
}

function renderContents() {
  const { meta, pages } = getDoc();
  const activeId = getActivePageId();
  // Called on every keystroke, so skip the rebuild unless the page list changed.
  const next = JSON.stringify([meta.title, activeId, pages.map((page) => [page.id, page.title])]);
  if (next === signature) return;
  signature = next;

  $('contents-title').textContent = meta.title || 'My Journal';
  const list = $('contents-list');
  const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  list.replaceChildren(...pages.map(({ id, title }, i) => el('li', {}, el('button', {
    type: 'button', class: 'contents-entry', 'data-id': id, 'aria-current': id === activeId ? 'page' : null,
  },
  el('span', { class: `contents-name${title ? '' : ' is-untitled'}` }, title || UNTITLED),
  el('span', { class: 'contents-leader', 'aria-hidden': 'true' }),
  el('span', { class: 'contents-number' }, i + 1)))));
  if (focusedId) list.querySelector(`[data-id="${CSS.escape(focusedId)}"]`)?.focus();
}
