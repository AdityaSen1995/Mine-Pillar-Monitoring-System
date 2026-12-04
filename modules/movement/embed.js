(() => {
  const moduleName = 'movement';
  const app = document.querySelector('.app');
  let previousHeight = 0;
  let frame = 0;
  function reportSize() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const height = Math.ceil(app?.getBoundingClientRect().height || 0);
      if (height > 0 && Math.abs(height - previousHeight) > 1) {
        previousHeight = height;
        window.parent.postMessage({ type: 'combined-module-size', module: moduleName, height }, '*');
      }
    });
  }
  if (app && 'ResizeObserver' in window) new ResizeObserver(reportSize).observe(app);
  window.addEventListener('load', reportSize);
  window.addEventListener('resize', reportSize);
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== window.location.origin) return;
    if (event.data?.type === 'combined-module-visible') {
      window.dispatchEvent(new Event('resize'));
      reportSize();
    }
  });
  reportSize();
})();
