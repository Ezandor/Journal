/**
 * block_registry.js: the list of journal widgets, and their settings panel.
 * The widgets themselves are in blocks_core.js and blocks_extra.js.
 *
 * Each entry in BLOCKS describes one type:
 *   label, hint, icon   shown in the block palette
 *   colSpan             width of a new block
 *   placement           'start' puts a new block at the top of the page
 *   untitled            true if the block shows no title of its own
 *   create()            { title, config, data } of a new block
 *   start(data)         optional: fill in today's values when a block is first used
 *   blank(data)         the data without what the user wrote, for reusable templates
 *   render(block, ctx)  the widget's body element
 *   settings(config)    fields for the settings panel in Layout Mode
 *   dependsOn(page)     optional page value the widget shows; it is redrawn when that changes
 *
 * `config` is structure (columns, hours, labels) and changes in Layout Mode.
 * `data` is what the user writes, and changes in Write Mode.
 *
 * Both may come from an imported file, so renderers read them through the
 * small checks in block_parts.js and never assume a field is present or well-formed.
 *
 * ctx, provided by page_engine.js:
 *   ctx.set(path, value)          typing: store without redrawing this block
 *   ctx.update(mutate, focusKey)  structural edit: store, redraw, focus a field
 *   ctx.page, ctx.renamePage(title)
 */
import { newId } from './state.js';
import { el } from './dom.js';
import { str, arr, int, setPath, addButton, removeButton } from './block_parts.js';
import {
  header_meta, text_prompt, checklist, hourly_schedule, table_grid, quadrant_board, scale_counter, column, readColumns,
} from './blocks_core.js';
import {
  calendar_month, year_pixel_grid, challenge_grid, cbt_stepper, radial_diagram, reference_panel, readMoods, newMood,
} from './blocks_extra.js';

export const BLOCKS = {
  header_meta, text_prompt, checklist, hourly_schedule, table_grid, quadrant_board, scale_counter,
  calendar_month, year_pixel_grid, challenge_grid, cbt_stepper, radial_diagram, reference_panel,
};

export const getBlockType = (type) => (Object.hasOwn(BLOCKS, type) ? BLOCKS[type] : null);

export function createBlock(type) {
  const { colSpan, create } = BLOCKS[type];
  return startBlock({ id: newId('blk'), type, colSpan, title: '', ...create() });
}

/** Give a block that was just put on a page today's date, month or year. Changes it in place. */
export function startBlock(block) {
  getBlockType(block.type)?.start?.(block.data);
  return block;
}

/** The block without the user's own writing. Unknown types are returned as they are. */
export function blankBlock(block) {
  const type = getBlockType(block.type);
  return type ? { ...block, data: type.blank(block.data) } : block;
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
          const [value] = f.options.find(([option]) => String(option) === event.target.value);
          if (f.apply) update((draft) => f.apply(draft, value));
          else save(f.path, value);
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

  /** A titled card in the panel, for list entries with several fields. */
  const card = (title, onRemove, ...children) => el('div', { class: 'set-card' },
    el('div', { class: 'set-card-head' }, title, onRemove && removeButton('Remove', onRemove)), children);

  builders.moods = (f) => {
    const moods = readMoods(config);
    return group(f.label,
      moods.map((mood, i) => el('div', { class: 'set-item' },
        el('input', {
          type: 'color', 'data-f': `${f.path}.${i}.color`, 'aria-label': `Mood ${i + 1} colour`, value: mood.color,
          oninput: (event) => type(`${f.path}.${i}.color`, event.target.value),
        }),
        textInput(`${f.path}.${i}.label`, mood.label, `Mood ${i + 1} name`),
        moods.length > 1 && removeButton('Remove mood', () => removeFrom(f, i)))),
      moods.length < 12 && addButton('Add mood', () => addTo(f, newMood())));
  };

  builders.steps = (f) => {
    const steps = arr(config[f.path]);
    return group(f.label,
      steps.map((step, i) => card(`Step ${i + 1}`, steps.length > 1 && (() => removeFrom(f, i)),
        textInput(`${f.path}.${i}.title`, step?.title, `Step ${i + 1} title`, 'Title'),
        textInput(`${f.path}.${i}.hint`, step?.hint, `Step ${i + 1} question`, 'Guiding question'),
        textInput(`${f.path}.${i}.ratings.0`, step?.ratings?.[0], `Step ${i + 1} rating`, 'Rate 0–100%: what? (optional)'),
        textInput(`${f.path}.${i}.ratings.1`, step?.ratings?.[1], `Step ${i + 1} second rating`, 'Second rating (optional)'))),
      steps.length < 12 && addButton('Add step', () => addTo(f, { title: '', hint: '', ratings: [] })));
  };

  const fields = getBlockType(block.type).settings(config).filter(Boolean);
  const focusKey = container.contains(document.activeElement) ? document.activeElement.dataset.f : null;
  container.replaceChildren(...fields.map((field) => builders[field.type](field)));
  if (focusKey) container.querySelector(`[data-f="${CSS.escape(focusKey)}"]`)?.focus();
}
