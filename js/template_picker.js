/** template_picker.js: the "New page" window, and saving a page as a template. */
import {
  UNTITLED, on, getDoc, getPage, getActivePage, addPage, patchPage, setMode, saveTemplate, deleteTemplate,
} from './state.js';
import { TEMPLATES, CATEGORIES, CUSTOM_CATEGORY, pageFromTemplate, templateFromPage } from './template_registry.js';
import { getBlockType } from './block_registry.js';
import { el, icon } from './dom.js';

const $ = (id) => document.getElementById(id);

const ALL = 'All';
let chosenCategory = ALL;
let targetPageId = null; // an empty page to fill, instead of adding a new one
let afterPick = () => {};
let notify = () => {};

/**
 * `onPicked` runs after a page was made; `showToast(message, undoable)` tells
 * the user about a change.
 */
export function mountTemplatePicker({ onPicked, showToast }) {
  afterPick = onPicked;
  notify = showToast;
  $('template-search').addEventListener('input', renderGrid);
  $('template-search').addEventListener('keydown', (event) => {
    // Enter opens the first match, instead of closing the window.
    if (event.key !== 'Enter') return;
    event.preventDefault();
    $('template-grid').querySelector('.template-open')?.click();
  });
  $('template-close').addEventListener('click', () => $('template-picker').close());
  $('template-picker').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close(); // the backdrop
  });
  on('change', () => { if ($('template-picker').open) renderAll(); });
  mountSaveDialog();
}

/** Open the picker. With `pageId`, the chosen template fills that empty page. */
export function openTemplatePicker(pageId = null) {
  targetPageId = pageId;
  chosenCategory = ALL;
  $('template-search').value = '';
  renderAll();
  $('template-picker').showModal();
  $('template-grid').scrollTop = 0;
  // On a touch screen, focusing the search box would open the keyboard over the templates.
  if (matchMedia('(pointer: coarse)').matches) $('template-close').focus();
  else $('template-search').focus();
}

/** Custom templates look like pages; give them the fields the cards show. */
const customTemplates = () => getDoc().customTemplates.map((template) => ({ ...template, category: CUSTOM_CATEGORY, custom: template }));

function renderAll() {
  const custom = customTemplates();
  const names = [ALL, ...(custom.length ? [CUSTOM_CATEGORY] : []), ...CATEGORIES];
  if (!names.includes(chosenCategory)) chosenCategory = ALL;
  $('template-categories').replaceChildren(...names.map((name) => el('button', {
    type: 'button', class: 'filter-chip', 'aria-pressed': String(name === chosenCategory),
    onclick: () => {
      chosenCategory = name;
      renderAll();
      $('template-categories').querySelector('[aria-pressed="true"]').focus();
    },
  }, name)));
  renderGrid();
}

function renderGrid() {
  const words = $('template-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = ({ title, category, description = '' }) => {
    const haystack = `${title} ${category} ${description}`.toLowerCase();
    return (chosenCategory === ALL || category === chosenCategory) && words.every((word) => haystack.includes(word));
  };
  const found = [...customTemplates(), ...TEMPLATES].filter(matches);
  const showBlank = !targetPageId && !words.length && chosenCategory === ALL;
  $('template-grid').replaceChildren(
    ...(showBlank ? [renderCard({ title: 'Blank page', description: 'Start from nothing', blank: true })] : []),
    ...found.map(renderCard),
  );
  $('template-none').hidden = found.length > 0 || showBlank;
  $('template-count').textContent = found.length === 1 ? '1 template' : `${found.length} templates`;
}

function renderCard(template) {
  const title = template.title || UNTITLED;
  return el('div', { class: 'template-card' },
    el('button', { type: 'button', class: 'template-open', onclick: () => use(template) },
      renderPreview(template),
      el('span', { class: 'template-title' }, title),
      el('span', { class: 'template-about' }, template.custom ? CUSTOM_CATEGORY : template.description)),
    template.custom && el('button', {
      type: 'button', class: 'library-remove', title: 'Delete template', 'aria-label': `Delete template ${title}`,
      onclick: () => {
        deleteTemplate(template.id);
        $('template-search').focus();
        notify(`Deleted the template “${title}”`, true);
      },
    }, icon('close')));
}

/** Rough height of each block type, in twelfths of the preview's width. */
const PREVIEW_HEIGHT = {
  header_meta: 1.4, text_prompt: 2.4, checklist: 2.8, hourly_schedule: 6, table_grid: 3.6, quadrant_board: 3, scale_counter: 1.6,
  calendar_month: 7, year_pixel_grid: 10, challenge_grid: 8, cbt_stepper: 8, radial_diagram: 7, reference_panel: 8,
};

/** A small sketch of the page: one box per block, at its real width. */
function renderPreview({ blank, build, blocks = [], paperStyle = 'dotted' }) {
  const list = blank ? [] : build ? build() : blocks;
  return el('span', { class: 'template-preview', 'data-paper': paperStyle, 'aria-hidden': 'true' },
    blank
      ? el('span', { class: 'preview-plus' }, icon('plus'))
      : list.slice(0, 14).map((block) => el('span', {
        class: `preview-block is-${getBlockType(block.type) ? block.type : 'other'}`,
        style: `--span:${block.colSpan};--rows:${PREVIEW_HEIGHT[block.type] ?? 2}`,
      })));
}

function use(template) {
  $('template-picker').close();
  if (template.blank) {
    addPage();
  } else {
    const page = pageFromTemplate(template.custom ?? template);
    const target = targetPageId && getPage(targetPageId);
    if (target && !target.blocks.length) {
      const { blocks, category, paperStyle } = page;
      patchPage(target.id, {
        blocks, category, paperStyle, title: target.title || page.title, stickers: [...target.stickers, ...page.stickers],
      });
    } else {
      addPage(page);
    }
  }
  setMode(template.blank ? 'layout' : 'write'); // a blank page needs blocks first
  afterPick(template);
}

/* ---------- Save as template ---------- */

let savingPageId = null;

export function openSaveTemplate(pageId) {
  savingPageId = pageId;
  $('save-template-name').value = getPage(pageId).title;
  $('save-template-keep').checked = false;
  $('save-template').returnValue = '';
  $('save-template').showModal();
  $('save-template-name').select();
}

function mountSaveDialog() {
  $('save-template').addEventListener('close', () => {
    const page = getPage(savingPageId) ?? getActivePage();
    if ($('save-template').returnValue !== 'ok' || !page) return;
    const title = $('save-template-name').value.trim() || UNTITLED;
    saveTemplate(templateFromPage(page, title, $('save-template-keep').checked));
    notify(`Saved “${title}” to ${CUSTOM_CATEGORY}`);
  });
}
