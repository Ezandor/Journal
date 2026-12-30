/** color_wheel.js: a round colour picker. The angle is the hue, the distance from the middle its strength. */
import { el } from './dom.js';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function hsvToHex({ h, s, v }) {
  const channel = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

export function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);
  let h = 0;
  if (range) h = v === r ? (g - b) / range : v === g ? 2 + (b - r) / range : 4 + (r - g) / range;
  return { h: (h * 60 + 360) % 360, s: v ? range / v : 0, v };
}

/** Returns `{ element, get, set }`. `onInput` receives each new colour as a hex value. */
export function createColorWheel(onInput) {
  let color = { h: 0, s: 1, v: 1 };
  const thumb = el('span', { class: 'wheel-thumb' });
  const wheel = el('div', { class: 'wheel', tabindex: 0, role: 'slider', 'aria-label': 'Colour. Left and right change the hue, up and down the strength.', 'aria-valuemin': 0, 'aria-valuemax': 360 }, thumb);
  const brightness = el('input', { type: 'range', class: 'wheel-brightness', min: 25, max: 100, 'aria-label': 'Brightness' });

  const show = () => {
    const angle = (color.h * Math.PI) / 180;
    thumb.style.left = `${50 + Math.sin(angle) * color.s * 50}%`;
    thumb.style.top = `${50 - Math.cos(angle) * color.s * 50}%`;
    thumb.style.backgroundColor = hsvToHex(color);
    wheel.style.setProperty('--dark', 1 - color.v);
    brightness.style.setProperty('--full', hsvToHex({ ...color, v: 1 }));
    brightness.value = Math.round(color.v * 100);
    wheel.setAttribute('aria-valuenow', Math.round(color.h));
    wheel.setAttribute('aria-valuetext', `Hue ${Math.round(color.h)}°, strength ${Math.round(color.s * 100)}%`);
  };
  const change = (part) => {
    color = { ...color, ...part };
    show();
    onInput(hsvToHex(color));
  };

  const pick = (event) => {
    const box = wheel.getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2;
    const y = event.clientY - box.top - box.height / 2;
    change({ h: ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360, s: clamp(Math.hypot(x, y) / (box.width / 2), 0, 1) });
  };
  let pointer = null; // only one: a palm resting on the screen must not move the colour
  wheel.addEventListener('pointerdown', (event) => {
    if (pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    wheel.setPointerCapture(pointer);
    pick(event);
  });
  wheel.addEventListener('pointermove', (event) => { if (event.pointerId === pointer) pick(event); });
  wheel.addEventListener('lostpointercapture', (event) => { if (event.pointerId === pointer) pointer = null; });
  wheel.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: { h: -5 }, ArrowRight: { h: 5 }, ArrowUp: { s: 0.05 }, ArrowDown: { s: -0.05 } }[event.key];
    if (!step) return;
    event.preventDefault();
    change({ h: (color.h + (step.h ?? 0) + 360) % 360, s: clamp(color.s + (step.s ?? 0), 0, 1) });
  });
  brightness.addEventListener('input', () => change({ v: Number(brightness.value) / 100 }));

  return {
    element: el('div', { class: 'color-wheel' }, wheel, brightness),
    get: () => hsvToHex(color),
    set(hex) {
      color = hexToHsv(hex);
      color.v = Math.max(0.25, color.v);
      show();
    },
  };
}
