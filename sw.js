/**
 * sw.js: lets the journal open without a connection.
 *
 * Online, everything comes from the server as usual, so a new version shows up
 * on the next load. Each successful load also refreshes the offline copy, all
 * files at once or none, so the copy never mixes two versions.
 *
 * The journal itself is not here. It is in IndexedDB, see storage.js.
 */
const CACHE = `journal-app:${new URL(self.registration.scope).pathname}`;
const PATIENCE = 4000; // on a connection that hangs, open the offline copy after this long

/** Every file the app loads. A new file must be added here, or it is missing offline. */
const FILES = [
  './',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './css/blocks.css',
  './css/layout.css',
  './css/pen.css',
  './css/print.css',
  './css/reader.css',
  './css/stickers.css',
  './css/tokens.css',
  './js/block_parts.js',
  './js/block_registry.js',
  './js/blocks_core.js',
  './js/blocks_extra.js',
  './js/color_wheel.js',
  './js/dom.js',
  './js/file_sync.js',
  './js/fullscreen.js',
  './js/install.js',
  './js/main.js',
  './js/page_engine.js',
  './js/pen.js',
  './js/pen_palette.js',
  './js/print.js',
  './js/pwa.js',
  './js/reader.js',
  './js/reference_content.js',
  './js/shortcuts.js',
  './js/state.js',
  './js/sticker_assets.js',
  './js/sticker_layer.js',
  './js/storage.js',
  './js/template_picker.js',
  './js/template_registry.js',
  './js/ui_chrome.js',
];

/** Windows that were opened from the offline copy. They get all their files from it. */
const offlineWindows = new Set();

/** addAll stores nothing unless every file arrived. */
async function refreshCopy() {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' })));
}

const fromCopy = async (request) => (await caches.open(CACHE)).match(request, { ignoreSearch: true });

self.addEventListener('install', (event) => {
  event.waitUntil(refreshCopy().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode !== 'navigate') {
    event.respondWith(loadFile(request, event.clientId));
  } else if (url.pathname.replace(/index\.html$/, '') === new URL(self.registration.scope).pathname) {
    event.respondWith(openApp(event));
  }
});

async function openApp(event) {
  try {
    const response = await fetch(event.request, { signal: AbortSignal.timeout(PATIENCE) });
    if (response.status >= 500) throw new Error(`The server answered ${response.status}`);
    event.waitUntil(refreshCopy().catch(() => {})); // keeps the previous copy
    return response;
  } catch (error) {
    const copy = await fromCopy('./');
    if (!copy) throw error;
    offlineWindows.add(event.resultingClientId);
    return copy;
  }
}

async function loadFile(request, clientId) {
  if (offlineWindows.has(clientId)) return (await fromCopy(request)) ?? fetch(request);
  try {
    return await fetch(request);
  } catch (error) {
    const copy = await fromCopy(request);
    if (!copy) throw error;
    return copy;
  }
}
