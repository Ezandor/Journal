/**
 * install.js: the Install button. Chrome, Edge and Samsung Internet hand out an
 * install prompt to show. Apple's browsers and Firefox don't, so there the
 * button explains where the browser keeps its own way of doing it.
 */
import { showDialog } from './ui_chrome.js';

let prompt = null; // the browser's own install question, once it offers one
let isInstalled = ['standalone', 'minimal-ui', 'window-controls-overlay']
  .some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches) || navigator.standalone === true;

const buttons = () => document.querySelectorAll('[data-action="install"]');

function render() {
  for (const button of buttons()) button.hidden = isInstalled;
}

// The offer can come at any moment, so listen before the interface is there.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // keeps Chrome's banner off the page; the button asks instead
  prompt = event;
});

window.addEventListener('appinstalled', () => {
  isInstalled = true;
  prompt = null;
  render();
});

export const mountInstall = render;

function stepsHere() {
  const { userAgent, maxTouchPoints } = navigator;
  const isMac = /Macintosh/.test(userAgent);
  // An iPad says it is a Mac, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (isMac && maxTouchPoints > 1)) {
    return {
      isSeparate: true,
      steps: '1. Tap the Share button, the square with an arrow pointing up.\n2. Choose Add to Home Screen. You may need to scroll down to find it.\n3. If there is an Open as Web App switch, leave it on, then tap Add.',
    };
  }
  if (/Android/.test(userAgent)) {
    return {
      steps: /Firefox/.test(userAgent)
        ? 'Firefox may only add a shortcut. For the full app, open this page in Chrome and tap Install there.\n\nA journal you have here stays in Firefox. To take it along, choose Edit, then Export, and import that file in Chrome.'
        : 'Open the browser’s menu and choose Install app or Add to Home screen.\n\nIf neither is there, the journal may already be installed, or this may be a private tab.',
    };
  }
  if (isMac && /Safari/.test(userAgent) && !/Chrome|Chromium|Edg/.test(userAgent)) {
    return { isSeparate: true, steps: 'In the menu bar, choose File, then Add to Dock.' };
  }
  if (/Firefox/.test(userAgent)) {
    return {
      steps: 'Open this page in Chrome or Edge and choose Install there.\n\nA journal you have here stays in Firefox. To take it along, choose Edit, then Export, and import that file in the other browser.',
    };
  }
  return {
    steps: 'Look for the install button at the right of the address bar, or for Install in the browser’s menu.\n\nIf neither is there, the journal may already be installed, or this may be a private window.',
  };
}

export async function install({ exportFile }) {
  if (prompt) {
    const offer = prompt;
    prompt = null; // each offer can be used once; the browser sends another if it is declined
    try {
      await offer.prompt();
      return;
    } catch (error) {
      console.info('The install prompt was refused:', error);
    }
  }
  const { steps, isSeparate } = stepsHere();
  if (!isSeparate) {
    await showDialog({ title: 'Install the journal', body: steps, okLabel: 'Close' });
    return;
  }
  const wantsExport = await showDialog({
    title: 'Install the journal',
    body: `${steps}\n\nThe installed app starts with an empty journal. To keep what you have written here, export it first. Then, in the app, choose Edit, then Import.`,
    okLabel: 'Export my journal',
    cancelLabel: 'Close',
  });
  if (wantsExport) exportFile();
}
