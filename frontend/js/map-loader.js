const ASSUMED_BYTES = 20e6;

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
    progress(loaded, total) {
      const percent = (loaded / (total || ASSUMED_BYTES)) * 100;
      const value = setPercent(total ? percent : Math.min(percent, 95));
      setStatus(`Loading campus map… ${value}%`);
    },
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
