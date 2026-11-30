/**
 * Map loader: progress bar, percentage text, and the "Map couldn't load" + Retry state.
 * It sits inside the map area, so the left rail stays usable while the model downloads.
 */
const ASSUMED_BYTES = 20e6; // only used when the server does not send a file size

export function createMapLoader({ root, progressBox, status, bar, fill, errorBox, retryButton, onRetry }) {
  function setStatus(text) {
    status.textContent = text;
  }

  function setPercent(percent) {
    const value = Math.max(0, Math.min(100, Math.round(percent)));
    fill.style.setProperty('--progress', `${value}%`);
    bar.setAttribute('aria-valuenow', String(value));
    return value;
  }

  retryButton.addEventListener('click', () => onRetry?.());

  return {
    start() {
      root.dataset.state = 'loading';
      errorBox.hidden = true;
      progressBox.hidden = false;
      setPercent(0);
      setStatus('Loading campus map… 0%');
    },
    /** Called while the file downloads. `total` is 0 when the size is unknown. */
    progress(loaded, total) {
      const percent = (loaded / (total || ASSUMED_BYTES)) * 100;
      const value = setPercent(total ? percent : Math.min(percent, 95));
      setStatus(`Loading campus map… ${value}%`);
    },
    /** Download finished, the browser is now unpacking the 3D data. */
    parsing() {
      setPercent(100);
      setStatus('Preparing the map…');
    },
    done() {
      root.dataset.state = 'hidden';
    },
    fail() {
      root.dataset.state = 'error';
      progressBox.hidden = true;
      errorBox.hidden = false;
      retryButton.focus({ preventScroll: true });
    },
  };
}
