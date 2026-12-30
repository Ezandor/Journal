/**
 * block_registry.js: the journal widgets.
 *
 * Each entry in BLOCKS describes one type:
 *   label, hint, icon   shown in the block palette
 *   colSpan             width of a new block
 *   placement           'start' puts a new block at the top of the page
 *   untitled            true if the block shows no title of its own
 *   create()            { title, config, data } of a new block
 *   render(block, ctx)  the widget's body element
 *   settings(config)    fields for the settings panel in Layout Mode
 *   dependsOn(page)     optional page value the widget shows; it is redrawn when that changes
 *
 * `config` is structure (columns, hours, labels) and changes in Layout Mode.
 * `data` is what the user writes, and changes in Write Mode.
 *
 * Both may come from an imported file, so renderers read them through the
 * small checks below and never assume a field is present or well-formed.
 *
 * ctx, provided by page_engine.js:
 *   ctx.set(path, value)          typing: store without redrawing this block
 *   ctx.update(mutate, focusKey)  structural edit: store, redraw, focus a field
 *   ctx.page, ctx.renamePage(title)
 */
import { newId } from './state.js';
import { el, icon } from './dom.js';

/* ---------- Reading untrusted values ---------- */

const str = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
const arr = (value) => (Array.isArray(value) ? value : []);
const obj = (value) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {});
const int = (value, min, max, fallback) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;

/** Set a dotted path, creating the containers it needs. */
export function setPath(target, path, value) {
  const keys = path.split('.');
  let node = target;
  keys.forEach((key, i) => {
    if (Array.isArray(node)) while (node.length < Number(key)) node.push(null);
    if (i === keys.length - 1) {
      node[key] = value;
      return;
    }
    if (node[key] === null || typeof node[key] !== 'object') node[key] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    node = node[key];
  });
}

/* ---------- Shared parts ---------- */

/** Multi-line field that grows with its text. The wrapper mirrors the text to set the height, so it also holds in print. */
function writeField(ctx, path, value, { label, placeholder = null, lines = 1, className = '', onkeydown = null } = {}) {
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

function checkField(ctx, path, checked, label) {
  return el('input', {
    type: 'checkbox',
    class: 'check',
    'data-f': path,
    'aria-label': label,
    checked: checked === true,
    onchange: (event) => ctx.set(path, event.target.checked),
  });
}

const addButton = (label, onclick) =>
  el('button', { type: 'button', class: 'add-btn', onclick }, icon('plus'), label);

const removeButton = (label, onclick) =>
  el('button', { type: 'button', class: 'remove-btn', 'aria-label': label, title: label, onclick }, icon('close'));

/* ---------- 1. Page header ---------- */

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MOODS = [
  ['Very low', 'M8.5 17q3.5-3.5 7 0'],
  ['Low', 'M8.5 16.4q3.5-2 7 0'],
  ['Okay', 'M8.5 15.6h7'],
  ['Good', 'M8.5 14.8q3.5 2.4 7 0'],
  ['Great', 'M8 14q4 5 8 0z'],
];

export function todayIso(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Monday = 0. Built from parts, because parsing the string would read it as UTC. */
function weekday(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return (new Date(year, month - 1, day).getDay() + 6) % 7;
}

function moodFace(path) {
  const face = icon('');
  face.setAttribute('viewBox', '0 0 24 24');
  face.innerHTML = `<circle cx="12" cy="12" r="9.5"/><path stroke-width="2.4" d="M9 10h.01M15 10h.01"/><path d="${path}"/>`;
  return face;
}

const header_meta = {
  label: 'Page header',
  hint: 'Title, date, weekday and mood',
  icon: 'b-header',
  colSpan: 12,
  placement: 'start',
  untitled: true,
  create: () => ({
    config: { showDate: true, showDays: true, showMood: true },
    data: { date: todayIso(), days: [weekday(todayIso())], mood: null },
  }),
  dependsOn: (page) => page.title,
  settings: () => [
    { type: 'toggle', path: 'showDate', label: 'Date' },
    { type: 'toggle', path: 'showDays', label: 'Days of the week' },
    { type: 'toggle', path: 'showMood', label: 'Mood' },
  ],
  render({ config, data }, ctx) {
    const days = arr(data.days);
    const title = el('input', {
      type: 'text', class: 'header-title', 'data-f': 'page.title', 'aria-label': 'Page title',
      placeholder: 'Untitled page', maxlength: 200, autocomplete: 'off', value: ctx.page.title,
      oninput: (event) => ctx.renamePage(event.target.value),
    });

    const pickDate = (event) => {
      const date = event.target.value;
      ctx.update((block) => {
        block.data.date = date;
        if (date) block.data.days = [weekday(date)];
      });
    };
    const toggleDay = (i) => ctx.update((block) => {
      const chosen = arr(block.data.days);
      block.data.days = chosen.includes(i) ? chosen.filter((d) => d !== i) : [...chosen, i].sort((a, b) => a - b);
    });
    const toggleMood = (n) => ctx.update((block) => { block.data.mood = block.data.mood === n ? null : n; });

    return el('div', { class: 'header-meta' },
      title,
      el('div', { class: 'header-row' },
        config.showDate !== false && el('input', {
          type: 'date', class: 'header-date', 'data-f': 'date', 'aria-label': 'Date', value: str(data.date), onchange: pickDate,
        }),
        config.showDays !== false && el('div', { class: 'day-pills', role: 'group', 'aria-label': 'Days of the week' },
          DAYS.map((name, i) => el('button', {
            type: 'button', class: 'day-pill', 'data-f': `day.${i}`, 'aria-label': name, title: name,
            'aria-pressed': String(days.includes(i)), onclick: () => toggleDay(i),
          }, name[0]))),
        config.showMood !== false && el('div', { class: 'mood-picker', role: 'group', 'aria-label': 'Mood' },
          MOODS.map(([name, path], i) => el('button', {
            type: 'button', class: 'mood-btn', 'data-f': `mood.${i + 1}`, 'aria-label': name, title: name,
            'aria-pressed': String(data.mood === i + 1), onclick: () => toggleMood(i + 1),
          }, moodFace(path))))));
  },
};

/* ---------- 2. Writing box ---------- */

const text_prompt = {
  label: 'Writing box',
  hint: 'Ruled lines with an optional prompt',
  icon: 'b-text',
  colSpan: 12,
  create: () => ({ title: 'Notes', config: { prompt: '', lines: 6 }, data: { text: '' } }),
  settings: () => [
    { type: 'text', path: 'prompt', label: 'Guiding prompt', placeholder: 'What went well today?' },
    { type: 'number', path: 'lines', label: 'Lines to start with', min: 1, max: 40, fallback: 6 },
  ],
  render({ title, config, data }, ctx) {
    const prompt = str(config.prompt);
    return el('div', { class: 'text-prompt' },
      prompt && el('p', { class: 'prompt' }, prompt),
      writeField(ctx, 'text', data.text, {
        label: title || prompt || 'Writing box', lines: int(config.lines, 1, 40, 6), className: 'ruled',
      }));
  },
};

/* ---------- 3. Checklist ---------- */

const checklist = {
  label: 'Checklist',
  hint: 'To-dos, symptoms, rooms to tidy',
  icon: 'b-check',
  colSpan: 6,
  create: () => ({
    title: 'To do',
    config: { allowAdd: true, columns: 1 },
    data: { items: [{ text: '', done: false }, { text: '', done: false }, { text: '', done: false }] },
  }),
  settings: () => [
    { type: 'select', path: 'columns', label: 'Columns', options: [[1, '1'], [2, '2'], [3, '3']], fallback: 1 },
    { type: 'toggle', path: 'allowAdd', label: 'Items can be added and removed' },
  ],
  render({ config, data }, ctx) {
    const items = arr(data.items).map(obj);
    const canAdd = config.allowAdd !== false;
    const insert = (index) => ctx.update((block) => {
      block.data.items = arr(block.data.items).toSpliced(index, 0, { text: '', done: false });
    }, `items.${index}.text`);
    const remove = (index) => ctx.update((block) => { block.data.items.splice(index, 1); }, `items.${Math.max(0, index - 1)}.text`);

    const onkeydown = (index) => (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (canAdd) insert(index + 1);
      }
      if (event.key === 'Backspace' && canAdd && event.target.value === '' && items.length > 1) {
        event.preventDefault();
        remove(index);
      }
    };

    return el('div', { class: 'checklist' },
      el('ul', { style: `columns:${int(config.columns, 1, 3, 1)}` },
        items.map((item, i) => el('li', {},
          checkField(ctx, `items.${i}.done`, item.done, `Done: item ${i + 1}`),
          writeField(ctx, `items.${i}.text`, item.text, { label: `Item ${i + 1}`, onkeydown: onkeydown(i) }),
          canAdd && removeButton('Remove item', () => remove(i))))),
      canAdd && addButton('Add item', () => insert(items.length)));
  },
};

/* ---------- 4. Hourly schedule ---------- */

const pad2 = (n) => String(n).padStart(2, '0');

function formatTime(minutes, clock) {
  const hour = Math.floor(minutes / 60);
  const minute = pad2(minutes % 60);
  if (clock === 24) return `${pad2(hour % 24)}:${minute}`;
  return `${pad2(hour % 12 || 12)}:${minute} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
}

const hourOptions = (from, to, clock) =>
  Array.from({ length: to - from + 1 }, (_, i) => [from + i, formatTime((from + i) * 60, clock)]);

const hourly_schedule = {
  label: 'Hourly schedule',
  hint: 'Time slots through the day',
  icon: 'b-clock',
  colSpan: 6,
  create: () => ({ title: 'Schedule', config: { start: 6, end: 24, step: 60, clock: 12 }, data: { slots: {} } }),
  settings: ({ start, clock }) => [
    { type: 'select', path: 'start', label: 'First slot', options: hourOptions(0, 23, clock), fallback: 6 },
    { type: 'select', path: 'end', label: 'Last slot', options: hourOptions(int(start, 0, 23, 6) + 1, 24, clock), fallback: 24 },
    { type: 'select', path: 'step', label: 'Slot length', options: [[60, '1 hour'], [30, '30 minutes'], [15, '15 minutes']], fallback: 60 },
    { type: 'select', path: 'clock', label: 'Clock', options: [[12, '12-hour'], [24, '24-hour']], fallback: 12 },
  ],
  render({ config, data }, ctx) {
    const start = int(config.start, 0, 23, 6);
    const end = Math.max(start + 1, int(config.end, 1, 24, 24));
    const step = [15, 30, 60].includes(config.step) ? config.step : 60;
    const slots = obj(data.slots);
    const rows = [];
    for (let t = start * 60; t <= end * 60; t += step) {
      // Keyed by time, so changing the range or slot length never moves an entry.
      const key = `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`;
      const label = formatTime(t, config.clock);
      rows.push(el('li', { class: t % 60 ? 'is-part-hour' : null },
        el('span', { class: 'slot-time' }, label),
        writeField(ctx, `slots.${key}`, slots[key], { label })));
    }
    return el('ul', { class: 'schedule' }, rows);
  },
};

/* ---------- 5. Table ---------- */

export const column = (label, type = 'text') => ({ id: newId('col'), label, type });

/** Column ids are part of a data path, so a file's odd ones are read by position instead. */
function readColumns(config) {
  return arr(config.columns).map(obj).map((col, i) => ({
    id: /^[\w-]+$/.test(col.id) && col.id !== '__proto__' ? col.id : `col${i}`,
    label: str(col.label),
    type: col.type === 'check' ? 'check' : 'text',
  }));
}

const table_grid = {
  label: 'Table',
  hint: 'Trackers and logs with text or tick columns',
  icon: 'b-table',
  colSpan: 12,
  create: () => ({
    title: 'Table',
    config: { columns: [column('Item'), column('Details'), column('Done', 'check')], rowLabels: null, rowHeader: '', allowAdd: true },
    data: { rows: [{ cells: {} }, { cells: {} }, { cells: {} }] },
  }),
  settings: (config) => [
    {
      type: 'columns', path: 'columns', label: 'Columns',
      onRemove: (block, i) => {
        const { id } = readColumns(block.config)[i];
        for (const row of arr(block.data.rows)) if (row?.cells) delete row.cells[id];
      },
    },
    {
      type: 'toggle', label: 'Fixed row labels', checked: Array.isArray(config.rowLabels),
      apply: (block, on) => {
        const count = Math.max(1, arr(block.data.rows).length);
        block.config.rowLabels = on ? Array.from({ length: count }, (_, i) => `Row ${i + 1}`) : null;
      },
    },
    Array.isArray(config.rowLabels) && { type: 'text', path: 'rowHeader', label: 'Heading above the labels' },
    Array.isArray(config.rowLabels)
      ? { type: 'list', path: 'rowLabels', label: 'Row labels', addLabel: 'Add row', onRemove: (block, i) => arr(block.data.rows).splice(i, 1) }
      : { type: 'toggle', path: 'allowAdd', label: 'Rows can be added and removed' },
  ],
  render({ title, config, data }, ctx) {
    const columns = readColumns(config);
    const labels = Array.isArray(config.rowLabels) ? config.rowLabels : null;
    const stored = arr(data.rows).map((row) => obj(obj(row).cells));
    const rows = labels ? labels.map((_, i) => stored[i] ?? {}) : stored;
    const canAdd = !labels && config.allowAdd !== false;

    const cell = (col, row, r) => {
      const path = `rows.${r}.cells.${col.id}`;
      const label = `${col.label || 'Column'}, ${labels ? str(labels[r]) : `row ${r + 1}`}`;
      return el('td', { class: `is-${col.type}` },
        col.type === 'check' ? checkField(ctx, path, row[col.id], label) : writeField(ctx, path, row[col.id], { label }));
    };

    return el('div', { class: 'table-grid' },
      el('table', { 'aria-label': title || 'Table' },
        el('colgroup', {},
          labels && el('col', { class: 'col-label' }),
          columns.map((col) => el('col', {
            // Tick columns are as narrow as their heading allows.
            style: col.type === 'check' ? `width:${Math.min(110, Math.max(46, col.label.length * 8 + 14))}px` : null,
          })),
          canAdd && el('col', { class: 'col-remove' })),
        el('thead', {}, el('tr', {},
          labels && el('th', { scope: 'col' }, str(config.rowHeader)),
          columns.map((col) => el('th', { scope: 'col', class: `is-${col.type}` }, col.label)),
          canAdd && el('td', { class: 'cell-remove' }))),
        el('tbody', {}, rows.map((row, r) => el('tr', {},
          labels && el('th', { scope: 'row' }, str(labels[r])),
          columns.map((col) => cell(col, row, r)),
          canAdd && el('td', { class: 'cell-remove' },
            removeButton('Remove row', () => ctx.update((block) => { block.data.rows.splice(r, 1); }))))))),
      canAdd && addButton('Add row', () => ctx.update((block) => {
        block.data.rows = [...arr(block.data.rows), { cells: {} }];
      }, columns.length ? `rows.${rows.length}.cells.${columns[0].id}` : undefined)));
  },
};

/* ---------- 6. Panels ---------- */

const PANEL_COUNTS = { 2: 2, 3: 3, '2x2': 4 };
const panelLayout = (value) => (Object.hasOwn(PANEL_COUNTS, value) ? String(value) : '2');

const quadrant_board = {
  label: 'Panels',
  hint: 'Two, three or a 2×2 set of titled boxes',
  icon: 'b-panels',
  colSpan: 12,
  create: () => ({
    title: 'Priorities',
    config: { layout: '3', lines: 5, panels: ['High', 'Medium', 'Low', ''] },
    data: { texts: ['', '', '', ''] },
  }),
  settings: ({ layout }) => [
    { type: 'select', path: 'layout', label: 'Arrangement', options: [['2', '2 side by side'], ['3', '3 side by side'], ['2x2', '2 × 2 grid']], fallback: '2' },
    { type: 'list', path: 'panels', label: 'Panel titles', size: PANEL_COUNTS[panelLayout(layout)] },
    { type: 'number', path: 'lines', label: 'Lines to start with', min: 1, max: 40, fallback: 5 },
  ],
  render({ config, data }, ctx) {
    const layout = panelLayout(config.layout);
    const titles = arr(config.panels);
    const texts = arr(data.texts);
    return el('div', { class: 'panels', 'data-layout': layout },
      Array.from({ length: PANEL_COUNTS[layout] }, (_, i) => el('div', { class: 'panel' },
        el('h4', {}, str(titles[i])),
        writeField(ctx, `texts.${i}`, texts[i], {
          label: str(titles[i]) || `Panel ${i + 1}`, lines: int(config.lines, 1, 40, 5),
        }))));
  },
};

/* ---------- 7. Rating or counter ---------- */

const COUNTER_ICONS = [['glass', 'Water glass'], ['star', 'Star'], ['heart', 'Heart'], ['moon', 'Moon'], ['circle', 'Circle']];

const scale_counter = {
  label: 'Rating or counter',
  hint: 'A 1–10 slider, or icons to tap',
  icon: 'b-scale',
  colSpan: 6,
  create: () => ({
    title: 'How anxious do I feel?',
    config: { style: 'slider', min: 1, max: 10, minLabel: 'Calm', maxLabel: 'Very anxious', icon: 'glass', count: 8 },
    data: { value: null },
  }),
  settings: ({ style }) => [
    { type: 'select', path: 'style', label: 'Style', options: [['slider', 'Slider'], ['icons', 'Icons to tap']], fallback: 'slider' },
    ...(style === 'icons'
      ? [
        { type: 'select', path: 'icon', label: 'Icon', options: COUNTER_ICONS, fallback: 'glass' },
        { type: 'number', path: 'count', label: 'How many', min: 1, max: 24, fallback: 8 },
      ]
      : [
        { type: 'number', path: 'min', label: 'Lowest', min: 0, max: 99, fallback: 1 },
        { type: 'number', path: 'max', label: 'Highest', min: 1, max: 100, fallback: 10 },
        { type: 'text', path: 'minLabel', label: 'Label at the low end' },
        { type: 'text', path: 'maxLabel', label: 'Label at the high end' },
      ]),
  ],
  render: (block, ctx) => (block.config.style === 'icons' ? renderIconCounter(block, ctx) : renderSlider(block, ctx)),
};

function renderSlider({ title, config, data }, ctx) {
  const min = int(config.min, 0, 99, 1);
  const max = Math.max(min + 1, int(config.max, 1, 100, 10));
  const isSet = Number.isFinite(data.value);
  const show = (value) => {
    wrap.classList.remove('is-unset');
    output.textContent = value;
    clear.hidden = false;
  };
  const input = el('input', {
    type: 'range', min, max, step: 1, 'data-f': 'value', 'aria-label': title || 'Rating',
    value: isSet ? data.value : Math.round((min + max) / 2),
    'aria-valuetext': isSet ? null : 'Not set',
    oninput: store,
    // Clicking exactly on the resting thumb fires no input event, but is still an answer.
    onclick: () => { if (wrap.classList.contains('is-unset')) store(); },
  });
  function store() {
    input.removeAttribute('aria-valuetext');
    show(input.value);
    ctx.set('value', Number(input.value));
  }
  const output = el('output', { class: 'scale-value' }, isSet ? input.value : '–');
  const clear = removeButton('Clear rating', () => ctx.update((block) => { block.data.value = null; }, 'value'));
  clear.hidden = !isSet;
  const wrap = el('div', { class: `scale ${isSet ? '' : 'is-unset'}` },
    el('div', { class: 'scale-row' }, input, output, clear),
    el('div', { class: 'scale-ends' },
      el('span', {}, [min, str(config.minLabel)].filter((s) => s !== '').join(' · ')),
      el('span', {}, [max, str(config.maxLabel)].filter((s) => s !== '').join(' · '))));
  return wrap;
}

function renderIconCounter({ title, config, data }, ctx) {
  const count = int(config.count, 1, 24, 8);
  const value = int(data.value, 0, count, 0);
  const name = COUNTER_ICONS.some(([id]) => id === config.icon) ? config.icon : 'glass';
  // Tapping the last filled icon takes it back.
  const pick = (n) => ctx.update((block) => { block.data.value = n === value ? n - 1 : n; });
  return el('div', { class: 'counter' },
    el('div', { class: 'counter-icons', role: 'group', 'aria-label': title || 'Counter' },
      Array.from({ length: count }, (_, i) => el('button', {
        type: 'button', class: 'counter-btn', 'data-f': `count.${i + 1}`,
        'aria-label': `${i + 1} of ${count}`, 'aria-pressed': String(i < value), onclick: () => pick(i + 1),
      }, icon(`c-${name}`)))),
    el('span', { class: 'counter-total' }, `${value} of ${count}`));
}

/* ---------- Registry ---------- */

export const BLOCKS = {
  header_meta, text_prompt, checklist, hourly_schedule, table_grid, quadrant_board, scale_counter,
};

export const getBlockType = (type) => (Object.hasOwn(BLOCKS, type) ? BLOCKS[type] : null);

export function createBlock(type) {
  const { colSpan, create } = BLOCKS[type];
  return { id: newId('blk'), type, colSpan, title: '', ...create() };
}

/* ---------- Settings panel ---------- */

/**
 * Fill `container` with the settings fields for a block.
 * `getBlock` returns its current version; `update(mutate, coalesceKey)` stores a change.
 */
export function renderBlockSettings(container, getBlock, update) {
  const redraw = () => renderBlockSettings(container, getBlock, update);
  const block = getBlock();
  const { config } = block;
  const save = (path, value) => update((draft) => setPath(draft.config, path, value));
  const type = (path, value) => update((draft) => setPath(draft.config, path, value), path);

  const textInput = (path, value, label, placeholder = null) => el('input', {
    type: 'text', 'data-f': path, 'aria-label': label, placeholder, value: str(value), autocomplete: 'off',
    oninput: (event) => type(path, event.target.value),
  });
  const labelled = (label, input) => el('label', { class: 'set-row' }, el('span', {}, label), input);
  const removeFrom = (field, i) => {
    update((draft) => {
      field.onRemove?.(draft, i);
      arr(draft.config[field.path]).splice(i, 1);
    });
    redraw();
  };
  const addTo = (field, item) => {
    const index = arr(getBlock().config[field.path]).length;
    save(`${field.path}.${index}`, item);
    redraw();
    container.querySelector(`[data-f^="${field.path}.${index}"]`)?.focus();
  };
  const group = (label, ...children) => el('fieldset', { class: 'set-group' }, el('legend', {}, label), children);

  const builders = {
    text: (f) => labelled(f.label, textInput(f.path, config[f.path], f.label, f.placeholder)),

    toggle: (f) => el('label', { class: 'set-check' },
      el('input', {
        type: 'checkbox', class: 'check', 'data-f': f.path ?? f.label,
        checked: f.path ? config[f.path] !== false : f.checked,
        onchange: (event) => {
          const { checked } = event.target;
          if (f.apply) update((draft) => f.apply(draft, checked));
          else save(f.path, checked);
          redraw();
        },
      }), f.label),

    select: (f) => {
      const known = f.options.some(([value]) => value === config[f.path]);
      return labelled(f.label, el('select', {
        'data-f': f.path,
        value: String(known ? config[f.path] : f.fallback),
        onchange: (event) => {
          // Option values are strings in the DOM, so look the typed one up.
          save(f.path, f.options.find(([value]) => String(value) === event.target.value)[0]);
          redraw();
        },
      }, f.options.map(([value, label]) => el('option', { value: String(value) }, label))));
    },

    number: (f) => labelled(f.label, el('input', {
      type: 'number', 'data-f': f.path, min: f.min, max: f.max, value: int(config[f.path], f.min, f.max, f.fallback),
      onchange: (event) => {
        const value = int(event.target.value === '' ? NaN : Number(event.target.value), f.min, f.max, f.fallback);
        event.target.value = value;
        save(f.path, value);
      },
    })),

    list: (f) => {
      const items = arr(config[f.path]);
      const length = f.size ?? items.length;
      return group(f.label,
        Array.from({ length }, (_, i) => el('div', { class: 'set-item' },
          textInput(`${f.path}.${i}`, items[i], `${f.label}: ${i + 1}`),
          !f.size && length > 1 && removeButton('Remove', () => removeFrom(f, i)))),
        !f.size && addButton(f.addLabel, () => addTo(f, '')));
    },

    columns: (f) => {
      const columns = readColumns(config);
      return group(f.label,
        columns.map((col, i) => el('div', { class: 'set-item' },
          textInput(`${f.path}.${i}.label`, col.label, `Column ${i + 1} name`),
          el('select', {
            'aria-label': `Column ${i + 1} type`, 'data-f': `${f.path}.${i}.type`, value: col.type,
            onchange: (event) => save(`${f.path}.${i}.type`, event.target.value),
          }, el('option', { value: 'text' }, 'Text'), el('option', { value: 'check' }, 'Tick box')),
          columns.length > 1 && removeButton('Remove column', () => removeFrom(f, i)))),
        columns.length < 16 && addButton('Add column', () => addTo(f, column(''))));
    },
  };

  const fields = getBlockType(block.type).settings(config).filter(Boolean);
  const focusKey = container.contains(document.activeElement) ? document.activeElement.dataset.f : null;
  container.replaceChildren(...fields.map((field) => builders[field.type](field)));
  if (focusKey) container.querySelector(`[data-f="${CSS.escape(focusKey)}"]`)?.focus();
}
