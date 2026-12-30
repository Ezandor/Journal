/** dom.js: small DOM helpers shared by the page engine, the blocks and the app chrome. */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Build an element. `on*` props become listeners, `value` and `checked` are set
 * as properties, everything else is an attribute. Null and false are skipped.
 * Text always goes in as text nodes, so journal content is never parsed as HTML.
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'value' || key === 'checked') continue;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  // Last, because a select needs its options and a range needs its min and max first.
  if (props.value !== undefined && props.value !== null) node.value = props.value;
  if (props.checked) node.checked = true;
  return node;
}

/** Build an SVG element. Same rules as `el`, attributes and listeners only. */
export function svg(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

/** An icon from the sprite in index.html. */
export function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

/** Place an open popover next to its button, inside the window. */
export function placePopover(popover, anchor) {
  const rect = anchor.getBoundingClientRect();
  const left = Math.min(rect.left, window.innerWidth - popover.offsetWidth - 8);
  const below = rect.bottom + 4;
  const fits = below + popover.offsetHeight < window.innerHeight - 8;
  const top = fits ? below : Math.min(rect.top - popover.offsetHeight - 4, window.innerHeight - popover.offsetHeight - 8);
  popover.style.left = `${Math.max(8, left)}px`;
  popover.style.top = `${Math.max(8, top)}px`;
}

/**
 * Run `rebuild`, then put focus and caret back on the field that had them.
 * Fields are matched by their `data-f` key, within the nearest `data-block`.
 */
export function keepFocus(container, rebuild) {
  const active = document.activeElement;
  const key = container.contains(active) ? active.dataset.f : undefined;
  const blockId = active?.closest?.('[data-block]')?.dataset.block;
  const start = active?.selectionStart;
  const end = active?.selectionEnd;
  const before = active?.value;
  rebuild();
  if (key === undefined || document.activeElement === active) return;
  const scope = blockId ? container.querySelector(`[data-block="${CSS.escape(blockId)}"]`) : container;
  const field = scope && findField(scope, key);
  if (!field) return;
  field.focus({ preventScroll: true });
  if (typeof start !== 'number' || !field.setSelectionRange) return;
  if (field.value === before) {
    field.setSelectionRange(start, end);
  } else {
    const caret = endOfChange(before, field.value); // undo or redo changed the text
    field.setSelectionRange(caret, caret);
  }
}

/** Where the changed part of `after` ends, compared with `before`. */
function endOfChange(before, after) {
  let same = 0;
  const limit = Math.min(before.length, after.length);
  while (same < limit && before.at(-1 - same) === after.at(-1 - same)) same += 1;
  return after.length - same;
}

export const findField = (scope, key) => scope.querySelector(`[data-f="${CSS.escape(key)}"]`);

const DRAG_THRESHOLD = 5;
const EDGE_ZONE = 40;
const EDGE_SPEED = 9;

/**
 * Follow a pointer from pointerdown to release.
 *   onStart()           the pointer moved far enough to count as a drag
 *   onFrame({ x, y, shift })  once per frame, and once more before onEnd
 *   onEnd(dropped)      false if cancelled by Escape or by the browser
 *   scroller            scrolls by itself while the pointer is near its edge
 */
export function trackDrag(startEvent, { scroller, onStart, onFrame, onEnd }) {
  const { pointerId, clientX, clientY } = startEvent;
  const point = { x: clientX, y: clientY, shift: startEvent.shiftKey };
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let dragging = false;
  let frame = 0;

  const loop = () => {
    const box = scroller.getBoundingClientRect();
    if (point.x >= box.left && point.x <= box.right) {
      if (point.y < box.top + EDGE_ZONE) scroller.scrollTop -= EDGE_SPEED;
      else if (point.y > box.bottom - EDGE_ZONE) scroller.scrollTop += EDGE_SPEED;
    }
    onFrame(point);
    frame = requestAnimationFrame(loop);
  };

  const finish = (dropped) => {
    controller.abort();
    if (!dragging) return;
    cancelAnimationFrame(frame);
    document.body.classList.remove('is-dragging-something');
    // The click that follows a drag must not press what is under the pointer.
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    if (dropped) onFrame(point);
    onEnd(dropped);
  };

  window.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointerId) return;
    point.x = event.clientX;
    point.y = event.clientY;
    point.shift = event.shiftKey;
    if (dragging || Math.hypot(point.x - clientX, point.y - clientY) < DRAG_THRESHOLD) return;
    dragging = true;
    window.getSelection()?.removeAllRanges();
    document.body.classList.add('is-dragging-something');
    onStart();
    loop();
  }, options);
  window.addEventListener('pointerup', (event) => { if (event.pointerId === pointerId) finish(true); }, options);
  window.addEventListener('pointercancel', (event) => { if (event.pointerId === pointerId) finish(false); }, options);
  window.addEventListener('keyup', (event) => { point.shift = event.shiftKey; }, options);
  window.addEventListener('keydown', (event) => {
    point.shift = event.shiftKey;
    if (event.key !== 'Escape' || !dragging) return;
    event.stopPropagation();
    finish(false);
  }, { ...options, capture: true });
}

function swallow(event) {
  event.preventDefault();
  event.stopPropagation();
}
