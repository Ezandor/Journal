/** main.js: app start-up. Load the stored journal, then mount the interface. */
import { startStorage, downloadJson, serializeJournal } from './storage.js';
import { mountPageEngine } from './page_engine.js';
import { mountStickerLayer } from './sticker_layer.js';
import { mountPenPalette } from './pen_palette.js';
import { mountPrint } from './print.js';
import { registerOfflineSupport } from './pwa.js';
import { mountChrome, setSaveStatus, showToast } from './ui_chrome.js';

async function start() {
  const { status, raw } = await startStorage({ onSaveStatus: setSaveStatus });
  mountChrome();
  document.getElementById('boot').remove();
  document.getElementById('app').hidden = false;
  mountPageEngine();
  mountStickerLayer(); // after the page engine, because stickers sit on its blocks
  mountPenPalette(); // looks for tick boxes on the drawn page
  mountPrint();
  registerOfflineSupport();

  if (status === 'recovered') {
    showToast('The saved journal could not be read, so a new one was started.', {
      actionLabel: 'Download the old data',
      onAction: () => downloadJson(serializeJournal(raw), 'journal-recovery.json'),
      sticky: true,
    });
  }
}

start();
