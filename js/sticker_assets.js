/**
 * sticker_assets.js: sticker images. Upload and compression, deduplication,
 * dropping unused images on export, and the built-in SVG pack.
 *
 * An asset is { name, mimeType, width, height, dataUrl }, stored once in the
 * journal's `assets` and shared by every sticker that shows it.
 */
import { newId } from './state.js';

const MAX_SIDE = 600;
const QUALITY = 0.85;

export const ACCEPTED_TYPES = 'image/png,image/webp,image/jpeg,image/svg+xml';

/* ---------- Upload ---------- */

/** Shrink an image file to MAX_SIDE and compress it. Rejects if the browser can't read it. */
export async function fileToAsset(file) {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  const source = isSvg ? await sizedSvg(file) : file;
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (!longest) throw new Error('The image has no size.');
    // Vector art scales up cleanly, so always draw it at full size.
    const ratio = isSvg ? MAX_SIDE / longest : Math.min(1, MAX_SIDE / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await compress(canvas, context);
    const extension = { 'image/webp': 'webp', 'image/jpeg': 'jpg' }[blob.type] ?? 'png';
    return {
      name: `${file.name.replace(/\.[^.]*$/, '') || 'image'}.${extension}`,
      mimeType: blob.type,
      width: canvas.width,
      height: canvas.height,
      dataUrl: await toDataUrl(blob),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas, type) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be compressed.'))), type, QUALITY);
});

/** WebP where the browser can write it. Safari can't and returns PNG, so opaque photos become JPEG there. */
async function compress(canvas, context) {
  const webp = await toBlob(canvas, 'image/webp');
  if (webp.type === 'image/webp') return webp;
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return webp;
  return toBlob(canvas, 'image/jpeg');
}

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Firefox draws nothing for an SVG without a width and height, so take them from the viewBox. */
async function sizedSvg(file) {
  const root = new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg') throw new Error('This is not an SVG image.');
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const fixed = (name) => (/^\d*\.?\d+(px)?$/.test(root.getAttribute(name) ?? '') ? parseFloat(root.getAttribute(name)) : 0);
  root.setAttribute('width', fixed('width') || box[2] || 300);
  root.setAttribute('height', fixed('height') || box[3] || 300);
  return new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' });
}

/* ---------- Asset dictionary ---------- */

/** The id of an identical image already in the journal, or a new id. */
export function assetIdFor(assets, asset) {
  const match = Object.entries(assets).find(([, stored]) => stored.dataUrl === asset.dataUrl);
  return match ? match[0] : newId('ast');
}

/** Ids of every image used on a page or in a custom template. */
export function usedAssetIds(doc) {
  const holders = [...doc.pages, ...doc.customTemplates];
  return new Set(holders.flatMap((holder) => (holder?.stickers ?? []).map((sticker) => sticker.assetId)));
}

/** The journal as exported: images that no sticker shows are left out. */
export function withoutUnusedAssets(doc) {
  const used = usedAssetIds(doc);
  return { ...doc, assets: Object.fromEntries(Object.entries(doc.assets).filter(([id]) => used.has(id))) };
}

/* ---------- Built-in stickers ---------- */

const LEAF = 'M0 0C-10-9-9-25 0-34C9-25 10-9 0 0Z';
const leaf = (x, y, angle, fill, size = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})"><path d="${LEAF}" fill="${fill}"/><path d="M0-2V-26" stroke="#fff" stroke-opacity=".45" stroke-width="1.2"/></g>`;

const star = (cx, cy, r, fill) => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 ? r * 0.5 : r;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${points}" fill="${fill}" stroke="${fill}" stroke-width="${(r * 0.22).toFixed(1)}" stroke-linejoin="round"/>`;
};

/** Torn-edge strip with a repeating pattern, slightly see-through like real washi tape. */
const tape = (fill, pattern) =>
  `<defs><pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse">${pattern}</pattern></defs>` +
  ['fill="' + fill + '"', 'fill="url(#p)"'].map((paint) =>
    `<path opacity=".88" ${paint} d="M4 0H176l4 5-4 5 4 5-4 5 4 5-4 5 4 5-4 5H4l-4-5 4-5-4-5 4-5-4-5 4-5-4-5z"/>`).join('');

const face = (fill, mouth, extra = '') =>
  `<circle cx="50" cy="50" r="44" fill="${fill}" stroke="#fff" stroke-width="5"/><g fill="none" stroke="#4a3b36" stroke-width="4.5" stroke-linecap="round">${mouth}</g>${extra}`;
const EYES = '<path d="M36 42v3M64 42v3"/>';
const CHEEKS = '<g fill="#e58a7b" opacity=".55"><circle cx="27" cy="56" r="6"/><circle cx="73" cy="56" r="6"/></g>';

const SAGE = '#86a17e';
const FERN = '#64836a';

const petals = Array.from({ length: 6 }, (_, i) =>
  `<ellipse cx="50" cy="24" rx="13.5" ry="21" fill="#e9a3a9" stroke="#fff" stroke-width="1.5" transform="rotate(${i * 60} 50 48)"/>`).join('');

const ART = [
  ['sprig', 'Leafy sprig', 100, 140,
    `<path d="M50 136C46 100 54 70 50 34" fill="none" stroke="${FERN}" stroke-width="3" stroke-linecap="round"/>` +
    leaf(49, 112, -58, SAGE) + leaf(49, 104, 56, FERN) + leaf(51, 84, -54, FERN) + leaf(51, 76, 54, SAGE) +
    leaf(51, 58, -46, SAGE, 0.9) + leaf(51, 52, 46, FERN, 0.9) + leaf(50, 36, 0, SAGE)],
  ['flower', 'Pink flower', 100, 140,
    `<path d="M50 60C53 90 48 110 51 136" fill="none" stroke="${FERN}" stroke-width="3.5" stroke-linecap="round"/>` +
    leaf(50, 112, 58, SAGE) + leaf(50, 122, -60, FERN) + petals + '<circle cx="50" cy="48" r="10" fill="#e6b655"/>'],
  ['lavender', 'Lavender', 80, 150,
    `<path d="M40 146C42 110 38 80 40 20" fill="none" stroke="${FERN}" stroke-width="2.5" stroke-linecap="round"/>` +
    leaf(40, 128, -40, SAGE, 0.9) + leaf(40, 120, 38, FERN, 0.9) +
    [80, 66, 52, 38].map((y, i) => leaf(40, y, -48, '#9a86c4', 0.62 - i * 0.05) + leaf(40, y, 48, '#7f69ae', 0.62 - i * 0.05)).join('') +
    leaf(40, 26, 0, '#9a86c4', 0.6)],
  ['tape-stripe', 'Striped tape', 180, 40, tape('#a9c0b4', '<path d="M-4 20 20-4M4 28 28 4" stroke="#fff" stroke-width="4" stroke-opacity=".6"/>')],
  ['tape-dot', 'Dotted tape', 180, 40, tape('#eeb9a6', '<circle cx="8" cy="8" r="3" fill="#fff" fill-opacity=".75"/>')],
  ['tape-check', 'Checked tape', 180, 40, tape('#b9b0d8', '<path d="M0 0h8v16H0zM0 0h16v8H0z" fill="#fff" fill-opacity=".32"/>')],
  ['star', 'Gold star', 100, 100, star(50, 53, 42, '#fff') + star(50, 53, 35, '#e9b949')],
  ['sparkles', 'Little stars', 110, 100, star(40, 58, 28, '#e9b949') + star(84, 28, 15, '#f0cd7c') + star(86, 78, 10, '#e9b949')],
  ['mood-happy', 'Happy face', 100, 100, face('#f3cf6d', `${EYES}<path d="M32 58Q50 78 68 58"/>`, CHEEKS)],
  ['mood-calm', 'Calm face', 100, 100, face('#a9cbb7', '<path d="M30 44q6 6 12 0M58 44q6 6 12 0M40 64q10 7 20 0"/>', CHEEKS)],
  ['mood-sad', 'Sad face', 100, 100, face('#a4bcd9', `${EYES}<path d="M36 70Q50 57 64 70"/>`, '<path d="M68 52q7 10 0 13q-7-3 0-13z" fill="#5f87b8"/>')],
  ['heart', 'Heart', 100, 92, '<path d="M50 86C20 64 7 48 7 30A22 22 0 0 1 50 21 22 22 0 0 1 93 30C93 48 80 64 50 86Z" fill="#d9737f" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="M20 31q1-11 11-13" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="5" stroke-linecap="round"/>'],
];

const BUILT_IN_PREFIX = 'builtin-';

export const isBuiltIn = (assetId) => assetId.startsWith(BUILT_IN_PREFIX);

/** [{ id, asset }]. Copied into the journal on first use, so the file never depends on this list. */
export const BUILT_IN_STICKERS = ART.map(([key, name, width, height, body]) => ({
  id: BUILT_IN_PREFIX + key,
  asset: {
    name,
    mimeType: 'image/svg+xml',
    width,
    height,
    dataUrl: `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`,
    )}`,
  },
}));
