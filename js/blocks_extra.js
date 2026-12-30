/** blocks_extra.js: calendar, pixel tracker, challenge, guided steps, diagram and reference card. */
import { newId } from './state.js';
import { el, svg, icon } from './dom.js';
import {
  str, arr, obj, int, DAYS, pad2, weekday, writeField, checkField, sliderField, stepper, rovingFocus,
} from './block_parts.js';
import { FEELING_WHEEL, REFERENCE_CARDS } from './reference_content.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const daysInMonth = (year, month) => new Date(year, month, 0).getDate(); // month counts from 1
const currentMonth = () => `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}`;

/* ---------- 8. Month calendar ---------- */

export const calendar_month = {
  label: 'Month calendar',
  hint: 'A dated month, or an undated grid',
  icon: 'b-calendar',
  colSpan: 12,
  create: () => ({ title: 'This month', config: { dated: true, notes: true }, data: { month: null, cells: {}, notes: {} } }),
  start(data) { data.month ??= currentMonth(); },
  blank: () => ({ month: null, cells: {}, notes: {} }),
  settings: () => [
    { type: 'toggle', path: 'dated', label: 'Show dates' },
    { type: 'toggle', path: 'notes', label: 'Notes at the bottom' },
  ],
  render({ config, data }, ctx) {
    const dated = config.dated !== false;
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(data.month) ? data.month : currentMonth();
    const [year, number] = month.split('-').map(Number);
    const cells = obj(data.cells);
    // Entries are stored under their date, so every month keeps its own.
    const notesKey = dated ? month : 'undated';

    const step = (by) => ctx.update((block) => {
      const next = new Date(year, number - 1 + by, 1);
      block.data.month = `${next.getFullYear()}-${pad2(next.getMonth() + 1)}`;
    });
    const cell = (key, day, label) => el('td', {},
      day && el('span', { class: 'cal-day' }, day),
      writeField(ctx, `cells.${key}`, cells[key], { label, lines: 2 }));

    const rows = [];
    if (dated) {
      // Five weeks do not fit every month, so draw as many as this one needs.
      const lead = weekday(`${month}-01`);
      const count = daysInMonth(year, number);
      for (let first = 1 - lead; first <= count; first += 7) {
        rows.push(DAYS.map((_, i) => {
          const day = first + i;
          if (day < 1 || day > count) return el('td', { class: 'is-outside' });
          return cell(`${month}-${pad2(day)}`, day, `${day} ${MONTHS[number - 1]}`);
        }));
      }
    } else {
      for (let week = 0; week < 5; week += 1) {
        rows.push(DAYS.map((name, i) => cell(`c${week * 7 + i}`, null, `${name}, week ${week + 1}`)));
      }
    }

    return el('div', { class: 'calendar' },
      dated && stepper(`${MONTHS[number - 1]} ${year}`, 'month', step),
      el('table', { 'aria-label': dated ? `${MONTHS[number - 1]} ${year}` : 'Month' },
        el('thead', {}, el('tr', {}, DAYS.map((name) => el('th', { scope: 'col', 'aria-label': name }, name.slice(0, 3))))),
        el('tbody', {}, rows.map((row) => el('tr', {}, row)))),
      config.notes !== false && el('div', { class: 'cal-notes' },
        el('h4', {}, 'Notes'),
        writeField(ctx, `notes.${notesKey}`, obj(data.notes)[notesKey], { label: 'Notes', lines: 3, className: 'ruled' })));
  },
};

/* ---------- 9. Pixel tracker ---------- */

const mood = (id, label, color) => ({ id, label, color });

export const defaultMoods = () => [
  mood('happy', 'Happy', '#f0c654'), mood('calm', 'Calm', '#86bf9b'), mood('okay', 'Okay', '#bcc3cd'),
  mood('tired', 'Tired', '#b79f82'), mood('anxious', 'Anxious', '#a68bd0'), mood('sad', 'Sad', '#6f97cc'),
  mood('angry', 'Angry', '#dd7168'),
];

export const newMood = () => mood(newId('mood'), '', '#8fb8b8');

/** The colour goes into a style, so accept nothing but a plain hex value. */
export const readMoods = (config) => arr(config.moods).map(obj).map((entry, i) => ({
  id: str(entry.id) || `mood${i}`,
  label: str(entry.label),
  color: /^#[0-9a-f]{6}$/i.test(entry.color) ? entry.color : '#999999',
}));

/** Mood picked from the legend to paint with, per block. A view choice, so it is not saved. */
const brushes = new Map();

export const year_pixel_grid = {
  label: 'Pixel Tracker',
  hint: 'A year in colours, one square a day',
  icon: 'b-pixels',
  colSpan: 8,
  create: () => ({ title: 'My year in moods', config: { moods: defaultMoods() }, data: { year: null, cells: {} } }),
  start(data) { data.year ??= new Date().getFullYear(); },
  blank: () => ({ year: null, cells: {} }),
  settings: () => [{ type: 'moods', path: 'moods', label: 'Moods' }],
  render({ id, config, data }, ctx) {
    const year = int(data.year, 1900, 2200, new Date().getFullYear());
    const moods = readMoods(config);
    const cells = { ...obj(data.cells) }; // kept in step below, so painting needs no redraw
    const find = (moodId) => moods.find((entry) => entry.id === moodId);

    const show = (button, date) => {
      const current = find(cells[date]);
      button.style.backgroundColor = current?.color ?? '';
      const [, month, day] = date.split('-').map(Number);
      const label = `${day} ${MONTHS[month - 1]}: ${current ? current.label || 'Unnamed mood' : 'not set'}`;
      button.setAttribute('aria-label', label);
      button.title = label;
    };
    const paint = (button, date) => {
      const brush = find(brushes.get(id));
      const position = moods.findIndex((entry) => entry.id === cells[date]);
      // With a mood picked, a click sets or clears it. Without one, clicks cycle through all moods.
      const next = brush ? (cells[date] === brush.id ? undefined : brush.id) : moods[position + 1]?.id;
      if (next === undefined) delete cells[date];
      else cells[date] = next;
      ctx.set(`cells.${date}`, next);
      show(button, date);
    };

    const buttons = [];
    const grid = el('div', { class: 'pixel-grid', role: 'group', 'aria-label': `Moods in ${year}` },
      el('span'), MONTHS.map((name) => el('span', { class: 'pixel-head', title: name }, name[0])),
      Array.from({ length: 31 }, (_, d) => [
        el('span', { class: 'pixel-head' }, d + 1),
        MONTHS.map((_name, m) => {
          if (d + 1 > daysInMonth(year, m + 1)) return el('span', { class: 'pixel-none' });
          const date = `${year}-${pad2(m + 1)}-${pad2(d + 1)}`;
          const button = el('button', { type: 'button', class: 'pixel', 'data-f': date, onclick: () => paint(button, date) });
          show(button, date);
          buttons.push(button);
          return button;
        }),
      ]));
    rovingFocus(grid, buttons, 12);

    const legend = el('div', { class: 'pixel-legend', role: 'group', 'aria-label': 'Mood to paint with' });
    const drawLegend = () => legend.replaceChildren(...moods.map((entry) => el('button', {
      type: 'button', class: 'legend-item', 'data-f': `mood.${entry.id}`, 'aria-pressed': String(brushes.get(id) === entry.id),
      onclick: () => {
        if (brushes.get(id) === entry.id) brushes.delete(id);
        else brushes.set(id, entry.id);
        drawLegend();
        [...legend.children].find((item) => item.dataset.f === `mood.${entry.id}`).focus();
      },
    }, el('span', { class: 'legend-dot', style: `background-color:${entry.color}` }), entry.label || 'Unnamed')));
    drawLegend();

    return el('div', { class: 'year-grid' },
      stepper(year, 'year', (by) => ctx.update((block) => { block.data.year = year + by; })),
      el('div', { class: 'pixel-layout' },
        grid,
        el('div', { class: 'pixel-side' },
          legend,
          el('p', { class: 'screen-hint' }, 'Click a day to change its colour, or pick a mood first and then click days.'))));
  },
};

/* ---------- 10. Challenge ---------- */

export const challenge_grid = {
  label: 'Challenge',
  hint: 'Numbered day cards to tick off',
  icon: 'b-challenge',
  colSpan: 12,
  create: () => ({ title: '30-day challenge', config: { days: 30 }, data: { items: [] } }),
  blank: (data) => ({ items: arr(data.items).map((item) => ({ text: str(obj(item).text), done: false })) }),
  settings: () => [
    { type: 'select', path: 'days', label: 'Length', options: [7, 12, 14, 21, 30, 31].map((n) => [n, `${n} days`]), fallback: 30 },
  ],
  render({ config, data }, ctx) {
    const days = int(config.days, 1, 31, 30);
    const items = arr(data.items).map(obj);
    return el('ol', { class: 'challenge', 'data-days': days },
      Array.from({ length: days }, (_, i) => {
        const card = el('li');
        card.append(
          el('div', { class: 'challenge-head' },
            el('span', {}, i + 1),
            checkField(ctx, `items.${i}.done`, items[i]?.done, `Day ${i + 1} done`, card)),
          writeField(ctx, `items.${i}.text`, items[i]?.text, { label: `Day ${i + 1}` }));
        return card;
      }));
  },
};

/* ---------- 11. Guided steps ---------- */

export const STOPP_STEPS = [
  { badge: 'S', title: 'Stop', hint: 'Pause for a moment. What just happened?', ratings: ['How strong is the feeling?'] },
  { badge: 'T', title: 'Take a breath', hint: 'Breathe slowly in and out. What do you notice in your body?', ratings: [] },
  { badge: 'O', title: 'Observe', hint: 'What thoughts are going through your mind? What are you reacting to?', ratings: ['How much do you believe the thought?'] },
  { badge: 'P', title: 'Pull back', hint: 'What is the bigger picture? What would you tell a friend? Is this fact or opinion?', ratings: [] },
  { badge: 'P', title: 'Practise what works', hint: 'What is the most helpful thing to do right now?', ratings: ['How strong is the feeling now?'] },
];

export const cbt_stepper = {
  label: 'Guided steps',
  hint: 'Reflection steps with 0–100% sliders',
  icon: 'b-steps',
  colSpan: 12,
  create: () => ({ title: 'STOPP', config: { steps: STOPP_STEPS.map((step) => ({ ...step, ratings: [...step.ratings] })) }, data: { steps: [] } }),
  blank: () => ({ steps: [] }),
  settings: () => [
    { type: 'steps', path: 'steps', label: 'Steps', onRemove: (block, i) => arr(block.data.steps).splice(i, 1) },
  ],
  render({ config, data }, ctx) {
    const answers = arr(data.steps).map(obj);
    return el('ol', { class: 'steps' }, arr(config.steps).map(obj).map((step, i) => {
      const title = str(step.title) || `Step ${i + 1}`;
      return el('li', {},
        el('span', { class: 'step-badge', 'aria-hidden': 'true' }, str(step.badge) || i + 1),
        el('div', { class: 'step-body' },
          el('h4', {}, title),
          str(step.hint) && el('p', { class: 'prompt' }, step.hint),
          writeField(ctx, `steps.${i}.text`, answers[i]?.text, { label: title, lines: 2, className: 'ruled' }),
          arr(step.ratings).map((label, r) => str(label) && el('div', { class: 'step-rating' },
            el('span', {}, label),
            sliderField(ctx, `steps.${i}.ratings.${r}`, arr(answers[i]?.ratings)[r], { min: 0, max: 100, step: 5, unit: '%', label })))));
    }));
  },
};

/* ---------- 12. Diagram ---------- */

/** Node positions are percentages of the diagram, so it holds at any block width. */
const around = (count, radiusX, radiusY, start = -90) => Array.from({ length: count }, (_, i) => {
  const angle = ((start + (360 / count) * i) * Math.PI) / 180;
  return { x: 50 + radiusX * Math.cos(angle), y: 50 + radiusY * Math.sin(angle) };
});

const DIAGRAMS = {
  hub: { min: 3, max: 8, count: 6, centre: 'The problem' },
  bubbles: { min: 3, max: 8, count: 6, centre: 'My stress' },
  rings: { min: 2, max: 5, count: 3, centre: 'Me' },
};
const diagramStyle = (value) => (Object.hasOwn(DIAGRAMS, value) ? value : 'hub');
const nodeCount = (config) => {
  const { min, max, count } = DIAGRAMS[diagramStyle(config.style)];
  return int(config.count, min, max, count);
};

export const radial_diagram = {
  label: 'Diagram',
  hint: 'Hub and spokes, bubbles, or rings',
  icon: 'b-diagram',
  colSpan: 12,
  create: () => ({
    title: 'Problem map',
    config: { style: 'hub', count: 6, centre: 'The problem', captions: [] },
    data: { centre: '', nodes: [] },
  }),
  blank: () => ({ centre: '', nodes: [] }),
  settings: (config) => [
    { type: 'select', path: 'style', label: 'Style', options: [['hub', 'Hub and spokes'], ['bubbles', 'Bubble cluster'], ['rings', 'Rings around me']], fallback: 'hub',
      apply: ({ config: draft }, style) => {
        // Follow the new style's caption, unless the user wrote their own.
        if (draft.centre === DIAGRAMS[diagramStyle(draft.style)].centre) draft.centre = DIAGRAMS[style].centre;
        draft.style = style;
      } },
    { type: 'number', path: 'count', label: 'How many around the centre', ...DIAGRAMS[diagramStyle(config.style)], fallback: DIAGRAMS[diagramStyle(config.style)].count },
    { type: 'text', path: 'centre', label: 'Centre caption' },
    { type: 'list', path: 'captions', label: diagramStyle(config.style) === 'rings' ? 'Ring captions, from the inside out' : 'Captions', size: nodeCount(config) },
  ],
  render({ title, config, data }, ctx) {
    const style = diagramStyle(config.style);
    const count = nodeCount(config);
    const captions = arr(config.captions);
    const nodes = arr(data.nodes);

    const node = (path, value, caption, { x, y, width, className = '', lines = 1 }) => el('div', {
      class: `node ${className}`, style: `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;width:${width}%`,
    },
    caption && el('span', { class: 'node-caption' }, caption),
    writeField(ctx, path, value, { label: caption || 'Diagram text', lines }));
    const canvas = (...shapes) => svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, shapes);
    const centreCaption = str(config.centre);

    if (style === 'rings') {
      // Bands of equal width around the middle, drawn from the outside in.
      const band = 50 / (count + 1);
      const radius = (i) => band * (i + 2) - 1;
      return el('div', { class: 'diagram is-rings', role: 'group', 'aria-label': title || 'Diagram' },
        canvas(Array.from({ length: count + 1 }, (_, i) => svg('circle', {
          cx: 50, cy: 50, r: i === count ? band - 1 : radius(count - 1 - i), class: i === count ? 'ring-centre' : `ring ring-${i % 2}`,
        }))),
        node('centre', data.centre, centreCaption, { x: 50, y: 50, width: band * 1.6, className: 'is-centre' }),
        Array.from({ length: count }, (_, i) => node(`nodes.${i}`, nodes[i], str(captions[i]), {
          x: 50, y: 50 - (radius(i) + (i ? radius(i - 1) : band - 1)) / 2, width: Math.min(46, radius(i) * 1.1), className: 'is-ring',
        })));
    }

    const isBubbles = style === 'bubbles';
    const points = around(count, 37, count > 6 ? 39 : 36);
    const width = count > 6 ? 21 : 25;
    return el('div', { class: `diagram is-${style}`, role: 'group', 'aria-label': title || 'Diagram' },
      canvas(points.map(({ x, y }) => svg('line', { x1: 50, y1: 50, x2: x, y2: y }))),
      node('centre', data.centre, centreCaption, { x: 50, y: 50, width: 27, className: 'is-centre', lines: 2 }),
      points.map((point, i) => node(`nodes.${i}`, nodes[i], str(captions[i]), {
        // Bubbles vary a little in size, so the cluster looks drawn rather than stamped.
        ...point, width: isBubbles ? width + [2, -2, 0][i % 3] : width, lines: 2,
      })));
  },
};

/* ---------- 13. Reference card ---------- */

const CARD_KINDS = [
  ['wheel', 'Feeling wheel'], ['feelings', 'List of feelings'], ['affirmations', 'Affirmations'],
  ['mirror', 'Mirror guide'], ['tips', 'Concentration tips'], ['custom', 'My own text'],
];
const cardKind = (value) => (Object.hasOwn(REFERENCE_CARDS, value) ? value : 'custom');

/** Title and data for a kind of card. */
export function referenceCard(kind) {
  const [title, sections] = REFERENCE_CARDS[kind];
  return { title, data: { sections: sections.map((section) => ({ ...section })), picked: [] } };
}

export const reference_panel = {
  label: 'Reference card',
  hint: 'Feelings, affirmations, tips or your own',
  icon: 'b-reference',
  colSpan: 12,
  create: () => ({ ...referenceCard('wheel'), config: { kind: 'wheel', editable: false } }),
  blank: (data) => ({ sections: arr(data.sections), picked: [] }),
  settings: (config) => [
    {
      type: 'select', path: 'kind', label: 'Card', options: CARD_KINDS, fallback: 'custom',
      apply: (block, kind) => {
        block.config.kind = kind;
        Object.assign(block, referenceCard(kind));
      },
    },
    config.kind !== 'wheel' && {
      type: 'toggle', label: 'Text can be edited in Write Mode', checked: config.editable === true,
      apply: (block, on) => { block.config.editable = on; },
    },
  ],
  render({ config, data }, ctx) {
    const kind = cardKind(config.kind);
    const picked = new Set(arr(data.picked).filter((word) => typeof word === 'string'));
    if (kind !== 'wheel' && config.editable === true) return renderCardEditor(arr(data.sections).map(obj), ctx);

    const pickable = kind === 'wheel' || kind === 'feelings';
    const summary = pickable && el('p', { class: 'picked', 'aria-live': 'polite' });
    const describe = () => {
      if (pickable) summary.textContent = picked.size ? `I feel: ${[...picked].join(', ')}` : 'Pick the words that fit how you feel.';
      summary.classList?.toggle('is-empty', !picked.size);
    };
    const toggle = (word, target) => {
      if (!picked.delete(word)) picked.add(word);
      target.setAttribute('aria-pressed', String(picked.has(word)));
      ctx.set('picked', [...picked]);
      describe();
    };
    const body = kind === 'wheel'
      ? renderWheel(picked, toggle)
      : el('div', { class: `card-sections is-${kind}` }, arr(data.sections).map(obj).map(({ title, text }) => {
        const lines = str(text).split('\n').filter((line) => line.trim());
        return el('div', { class: 'card-section' },
          str(title) && el('h4', {}, title),
          kind === 'feelings'
            ? el('div', { class: 'chips' }, lines.map((word) => el('button', {
              type: 'button', class: 'chip', 'aria-pressed': String(picked.has(word)), onclick: (event) => toggle(word, event.currentTarget),
            }, word)))
            : el('ul', {}, lines.map((line) => el('li', {}, line))));
      }));
    if (pickable) describe();
    return el('div', { class: 'reference' }, body, summary);
  },
};

function renderCardEditor(sections, ctx) {
  return el('div', { class: 'card-sections is-editing' }, sections.map(({ title, text }, i) => el('div', { class: 'card-section' },
    el('input', {
      type: 'text', class: 'card-title', 'data-f': `sections.${i}.title`, 'aria-label': `Heading ${i + 1}`, placeholder: 'Heading',
      value: str(title), oninput: (event) => ctx.set(`sections.${i}.title`, event.target.value),
    }),
    writeField(ctx, `sections.${i}.text`, text, { label: `${str(title) || `Section ${i + 1}`}, one point per line`, lines: 3 }))),
  el('div', { class: 'card-tools' },
    el('button', {
      type: 'button', class: 'add-btn',
      onclick: () => ctx.update((block) => { block.data.sections = [...arr(block.data.sections), { title: '', text: '' }]; }, `sections.${sections.length}.title`),
    }, icon('plus'), 'Add section'),
    sections.length > 1 && el('button', {
      type: 'button', class: 'add-btn', onclick: () => ctx.update((block) => { block.data.sections.pop(); }),
    }, icon('close'), 'Remove last section')));
}

const WHEEL_RADII = [0, 105, 215, 335];

/** Three rings of feelings. Each word gets a wedge, and its label runs outwards along it. */
function renderWheel(picked, toggle) {
  const point = (radius, degrees) => {
    const angle = ((degrees - 90) * Math.PI) / 180;
    return `${(radius * Math.cos(angle)).toFixed(2)} ${(radius * Math.sin(angle)).toFixed(2)}`;
  };
  const wedges = [];
  const wedge = (word, ring, from, to, color) => {
    const [inner, outer] = [WHEEL_RADII[ring], WHEEL_RADII[ring + 1]];
    const middle = (from + to) / 2;
    const flip = middle > 180;
    const radius = ring === 0 ? 66 : (inner + outer) / 2;
    const path = `M${point(inner, from)}L${point(outer, from)}A${outer} ${outer} 0 0 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 0 0 ${point(inner, from)}Z`;
    const group = svg('g', {
      class: `wedge ring-${ring}`, role: 'button', 'data-f': `wheel.${wedges.length}`, 'aria-label': word, 'aria-pressed': String(picked.has(word)),
      onclick: () => toggle(word, group),
      onkeydown: (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        toggle(word, group);
      },
    },
    svg('path', { d: path, fill: color }),
    svg('text', {
      transform: ring === 0
        ? `translate(${point(radius, middle)})`
        : `translate(${point(radius, middle)}) rotate(${flip ? middle + 90 : middle - 90})`,
      'text-anchor': 'middle', 'dominant-baseline': 'central',
    }, word));
    wedges.push(group);
  };

  const share = 360 / FEELING_WHEEL.length;
  FEELING_WHEEL.forEach(([core, color, related], c) => {
    const start = c * share;
    wedge(core, 0, start, start + share, color);
    const part = share / related.length;
    related.forEach(([word, closer], r) => {
      const from = start + r * part;
      wedge(word, 1, from, from + part, color);
      const slice = part / closer.length;
      closer.forEach((name, n) => wedge(name, 2, from + n * slice, from + (n + 1) * slice, color));
    });
  });
  const wheel = svg('svg', { class: 'wheel', viewBox: '-340 -340 680 680', role: 'group', 'aria-label': 'Feeling wheel' }, wedges);
  rovingFocus(wheel, wedges);
  return wheel;
}
