/** fullscreen.js: the full screen buttons. Safari on iPhone has no full screen for pages, so they stay hidden there. */

const root = document.documentElement;
const enter = root.requestFullscreen ?? root.webkitRequestFullscreen;
const leave = document.exitFullscreen ?? document.webkitExitFullscreen;
const isSupported = Boolean(enter && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled));
const isFullscreen = () => Boolean(document.fullscreenElement ?? document.webkitFullscreenElement);

export function mountFullscreen() {
  for (const element of document.querySelectorAll('[data-fullscreen]')) element.hidden = !isSupported;
  document.addEventListener('fullscreenchange', renderButtons);
  document.addEventListener('webkitfullscreenchange', renderButtons);
  renderButtons();
}

export async function toggleFullscreen() {
  try {
    await (isFullscreen() ? leave.call(document) : enter.call(root));
  } catch (error) {
    console.info('Full screen was refused:', error);
  }
}

function renderButtons() {
  const label = isFullscreen() ? 'Exit full screen' : 'Full screen';
  for (const button of document.querySelectorAll('[data-action="fullscreen"]')) {
    button.querySelector('use').setAttribute('href', isFullscreen() ? '#i-shrink' : '#i-expand');
    const text = button.querySelector('span');
    if (text) text.textContent = label;
    else {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
  }
}
