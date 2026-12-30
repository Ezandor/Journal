/** pwa.js: what makes the journal installable. The offline copy itself is in sw.js. */

/** Not available on plain http or in some private windows. The journal then simply needs a connection. */
export function registerOfflineSupport() {
  navigator.serviceWorker?.register('./sw.js').catch((error) => console.info('No offline support here:', error));
}

/** Give the browser or app window the colour of what is at its top edge. */
export function matchBrowserColor() {
  const surface = document.body.dataset.view === 'read' ? '--desk' : '--chrome';
  const color = getComputedStyle(document.documentElement).getPropertyValue(surface).trim();
  document.querySelector('meta[name="theme-color"]').content = color;
}
