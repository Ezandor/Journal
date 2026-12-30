/** shortcuts.js: keyboard shortcuts for the whole app. Esc belongs to whatever is open, see sticker_layer.js. */

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

/** Fields that are not part of the journal keep the browser's own undo. */
const OWN_UNDO = 'dialog input, .page-rename';

export function mountShortcuts({ save, undo, redo }) {
  const actions = { s: save, z: undo, y: redo, 'shift+z': redo };

  window.addEventListener('keydown', (event) => {
    if (!(isMac ? event.metaKey : event.ctrlKey) || event.altKey || event.isComposing) return;
    // On a non-Latin keyboard `key` is another letter, so go by the key's position there.
    const letter = /^[a-z]$/i.test(event.key) ? event.key.toLowerCase() : event.code.replace(/^Key/, '').toLowerCase();
    const name = `${event.shiftKey ? 'shift+' : ''}${letter}`;
    if (!Object.hasOwn(actions, name)) return;
    if (name !== 's' && event.target.closest?.(OWN_UNDO)) return;

    event.preventDefault(); // also stops the browser's "save web page" window
    const isBusy = document.body.classList.contains('is-dragging-something') || document.querySelector('dialog[open]');
    if (isBusy || (name === 's' && event.repeat)) return;
    if (name !== 's') document.querySelector('[popover]:popover-open')?.hidePopover(); // it may show what is being undone
    actions[name]();
  });

  const label = (key) => (isMac ? `⌘${key}` : `Ctrl+${key}`);
  for (const button of document.querySelectorAll('[data-shortcut]')) {
    const key = button.dataset.shortcut;
    button.title += ` (${key === 'Y' && isMac ? '⇧⌘Z' : label(key)})`;
  }
}
