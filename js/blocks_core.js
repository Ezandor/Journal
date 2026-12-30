/** blocks_core.js: page header, writing box, checklist, schedule, table, panels and rating. */
import { newId } from './state.js';
import { el, icon } from './dom.js';
import {
  str, arr, obj, int, DAYS, pad2, todayIso, weekday, writeField, checkField, addButton, removeButton, sliderField,
} from './block_parts.js';

/* ---------- 1. Page header ---------- */

const MOODS = [
  ['Very low', 'M8.5 17q3.5-3.5 7 0'],
  ['Low', 'M8.5 16.4q3.5-2 7 0'],
  ['Okay', 'M8.5 15.6h7'],
  ['Good', 'M8.5 14.8q3.5 2.4 7 0'],
  ['Great', 'M8 14q4 5 8 0z'],
];

function moodFace(path) {
  const face = icon('');
  face.setAttribute('viewBox', '0 0 24 24');
  face.innerHTML = `<circle cx="12" cy="12" r="9.5"/><path stroke-width="2.4" d="M9 10h.01M15 10h.01"/><path d="${path}"/>`;
  return face;
}

export const header_meta = {
  label: 'Page header',
  hint: 'Title, date, weekday and mood',
  icon: 'b-header',
  colSpan: 12,
  placement: 'start',
  untitled: true,
  create: () => ({
    config: { showDate: true, showDays: true, showMood: true },
    data: { date: null, days: [], mood: null },
  }),
  start(data) {
    if (data.date !== null) return;
    data.date = todayIso();
    data.days = [weekday(data.date)];
  },
  blank: () => ({ date: null, days: [], mood: null }),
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

export const text_prompt = {
  label: 'Writing box',
  hint: 'Ruled lines with an optional prompt',
  icon: 'b-text',
  colSpan: 12,
  create: () => ({ title: 'Notes', config: { prompt: '', lines: 6 }, data: { text: '' } }),
  blank: () => ({ text: '' }),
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

export const checklist = {
  label: 'Checklist',
  hint: 'To-dos, symptoms, rooms to tidy',
  icon: 'b-check',
  colSpan: 6,
  create: () => ({
    title: 'To do',
    config: { allowAdd: true, columns: 1 },
    data: { items: [{ text: '', done: false }, { text: '', done: false }, { text: '', done: false }] },
  }),
  blank: (data) => ({ items: arr(data.items).map((item) => ({ text: str(obj(item).text), done: false })) }),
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

function formatTime(minutes, clock) {
  const hour = Math.floor(minutes / 60);
  const minute = pad2(minutes % 60);
  if (clock === 24) return `${pad2(hour % 24)}:${minute}`;
  return `${pad2(hour % 12 || 12)}:${minute} ${hour % 24 < 12 ? 'AM' : 'PM'}`;
}

const hourOptions = (from, to, clock) =>
  Array.from({ length: to - from + 1 }, (_, i) => [from + i, formatTime((from + i) * 60, clock)]);

export const hourly_schedule = {
  label: 'Hourly schedule',
  hint: 'Time slots through the day',
  icon: 'b-clock',
  colSpan: 6,
  create: () => ({ title: 'Schedule', config: { start: 6, end: 24, step: 60, clock: 12 }, data: { slots: {} } }),
  blank: () => ({ slots: {} }),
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
export function readColumns(config) {
  return arr(config.columns).map(obj).map((col, i) => ({
    id: /^[\w-]+$/.test(col.id) && col.id !== '__proto__' ? col.id : `col${i}`,
    label: str(col.label),
    type: col.type === 'check' ? 'check' : 'text',
  }));
}

export const table_grid = {
  label: 'Table',
  hint: 'Trackers and logs with text or tick columns',
  icon: 'b-table',
  colSpan: 12,
  create: () => ({
    title: 'Table',
    config: { columns: [column('Item'), column('Details'), column('Done', 'check')], rowLabels: null, rowHeader: '', allowAdd: true },
    data: { rows: [{ cells: {} }, { cells: {} }, { cells: {} }] },
  }),
  blank: (data) => ({ rows: arr(data.rows).map(() => ({ cells: {} })) }),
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
    Array.isArray(config.rowLabels) && {
      type: 'select', path: 'labelWidth', label: 'Label column', options: [['narrow', 'Narrow'], ['wide', 'Wide']], fallback: 'narrow',
    },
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
          labels && el('col', { class: config.labelWidth === 'wide' ? 'col-label is-wide' : 'col-label' }),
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

export const quadrant_board = {
  label: 'Panels',
  hint: 'Two, three or a 2×2 set of titled boxes',
  icon: 'b-panels',
  colSpan: 12,
  create: () => ({
    title: 'Priorities',
    config: { layout: '3', lines: 5, panels: ['High', 'Medium', 'Low', ''] },
    data: { texts: ['', '', '', ''] },
  }),
  blank: () => ({ texts: ['', '', '', ''] }),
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

export const scale_counter = {
  label: 'Rating or counter',
  hint: 'A 1–10 slider, or icons to tap',
  icon: 'b-scale',
  colSpan: 6,
  create: () => ({
    title: 'How anxious do I feel?',
    config: { style: 'slider', min: 1, max: 10, minLabel: 'Calm', maxLabel: 'Very anxious', icon: 'glass', count: 8 },
    data: { value: null },
  }),
  blank: () => ({ value: null }),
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
  return sliderField(ctx, 'value', data.value, {
    min, max, label: title || 'Rating', minLabel: str(config.minLabel), maxLabel: str(config.maxLabel),
  });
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
