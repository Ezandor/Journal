/**
 * file_sync.js: Ctrl+S. Saves straight to a .json file the user picked, in
 * browsers with the File System Access API (Chrome, Edge and other Chromium
 * browsers). Everywhere else saving downloads a copy, exactly like Export.
 *
 * The link is kept in IndexedDB, outside the journal, because it belongs to
 * this browser: { handle, name, modified, savedAt }
 *   modified  the file's own date after our last save, to notice outside changes
 *   savedAt   the journal's updatedAt when it was last saved to the file
 */
import { on, getDoc } from './state.js';
import { exportFileName, exportJournal, journalFileContent, readKey, writeKey } from './storage.js';

export const canLinkFile = typeof window.showSaveFilePicker === 'function';

const KEY = 'file';
let link = null;
let busy = false;
let onLinkChange = () => {};

/** `onChange({ name, upToDate } | null)` runs whenever the shown state may have changed. */
export async function mountFileSync({ onChange }) {
  if (!canLinkFile) return;
  onLinkChange = onChange;
  on('change', ({ reason }) => {
    // The file holds the journal that was just replaced. Saving must not overwrite it with another one.
    if (reason === 'import' && link) unlinkFile();
    else report();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh(); // another tab may have linked or saved
  });
  await refresh();
}

/** In a browser without storage the link lasts until the tab closes. */
async function refresh() {
  link = await readKey(KEY).catch(() => link) ?? null;
  report();
}

function report() {
  onLinkChange(link && { name: link.name, upToDate: link.savedAt === getDoc().meta.updatedAt });
}

async function setLink(next) {
  link = next;
  report();
  await writeKey(KEY, next).catch((error) => console.warn('The file link will not be remembered:', error));
}

export const unlinkFile = () => setLink(null);

/**
 * Save the journal to the linked file, asking for one the first time.
 * `confirmOverwrite(name)` is asked when something else changed the file.
 * Returns { status, name } where status is 'saved', 'downloaded', 'cancelled',
 * 'denied' (no permission) or 'failed'.
 */
export async function saveToFile({ confirmOverwrite }) {
  if (!canLinkFile) return { status: 'downloaded', name: exportJournal() };
  if (busy) return { status: 'cancelled' };
  busy = true;
  try {
    await refresh();
    if (link && !(await stillExists(link.handle))) link = null; // moved or deleted: ask for a new place
    if (!link) return await saveToNewFile();

    const { handle, name, modified } = link;
    if (!(await mayWrite(handle))) return { status: 'denied', name };
    if ((await handle.getFile()).lastModified !== modified && !(await confirmOverwrite(name))) return { status: 'cancelled' };
    return await write(handle);
  } catch (error) {
    if (error.name === 'AbortError') return { status: 'cancelled' }; // the picker was closed
    console.warn('Could not save to the file:', error);
    return { status: error.name === 'NotAllowedError' ? 'denied' : 'failed', name: link?.name };
  } finally {
    busy = false;
  }
}

async function saveToNewFile() {
  const handle = await window.showSaveFilePicker({
    suggestedName: exportFileName(),
    types: [{ description: 'Journal', accept: { 'application/json': ['.json'] } }],
  });
  return write(handle);
}

/** The browser writes to a temporary file and swaps it in on close, so a crash cannot leave half a journal. */
async function write(handle) {
  const doc = getDoc();
  const stream = await handle.createWritable();
  await stream.write(journalFileContent(doc));
  await stream.close();
  const { lastModified } = await handle.getFile();
  await setLink({ handle, name: handle.name, modified: lastModified, savedAt: doc.meta.updatedAt });
  return { status: 'saved', name: handle.name };
}

const READ_WRITE = { mode: 'readwrite' };

async function mayWrite(handle) {
  return (await handle.queryPermission(READ_WRITE)) === 'granted'
    || (await handle.requestPermission(READ_WRITE)) === 'granted';
}

async function stillExists(handle) {
  try {
    await handle.getFile();
    return true;
  } catch (error) {
    return error.name !== 'NotFoundError'; // without permission yet we cannot tell, so assume it does
  }
}
