/**
 * Lightweight dev-only performance overlay.
 * Loaded dynamically only when `import.meta.env.DEV` is true so Vite strips it
 * completely from production builds.
 *
 * Toggle visibility with Ctrl+Shift+P / Cmd+Shift+P.
 * Pass `?no-perf` in the URL to start hidden.
 *
 * @param {import('three').WebGLRenderer} renderer
 */
export function createPerfOverlay(renderer) {
  const params = new URLSearchParams(window.location.search);
  let visible = !params.has('no-perf');

  const el = document.createElement('div');
  el.id = 'mj-perf-overlay';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = [
    'position:fixed',
    'top:10px',
    'left:10px',
    'z-index:9999',
    'pointer-events:none',
    'padding:5px 9px',
    'border-radius:999px',
    'background:rgba(16,14,12,0.72)',
    'color:#f4ede2',
    'font:11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace',
    'letter-spacing:0.01em',
    'white-space:nowrap',
    'backdrop-filter:blur(4px)',
    visible ? 'display:block' : 'display:none',
  ].join(';');
  el.textContent = '-- fps | -- ms | -- calls | -- tris | -- tex';
  document.body.appendChild(el);

  const prevAutoReset = renderer.info.autoReset;
  renderer.info.autoReset = false;

  let accumMs = 0;
  let frameCount = 0;
  let lastUpdateAt = performance.now();

  function onKeyDown(e) {
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault();
      visible = !visible;
      el.style.display = visible ? 'block' : 'none';
    }
  }
  window.addEventListener('keydown', onKeyDown);

  function beginFrame() {
    renderer.info.reset();
  }

  /** @param {number} frameMs */
  function endFrame(frameMs) {
    accumMs += frameMs;
    frameCount += 1;

    const now = performance.now();
    const elapsed = now - lastUpdateAt;
    if (elapsed < 250) return;

    const avgMs = frameCount > 0 ? accumMs / frameCount : 0;
    const fps = avgMs > 0 ? Math.min(999, Math.round(1000 / avgMs)) : 0;
    if (visible) {
      const r = renderer.info.render;
      const m = renderer.info.memory;
      el.textContent =
        `${fps} fps | ${avgMs.toFixed(1)} ms | ${r.calls} calls | ${r.triangles.toLocaleString()} tris | ${m.textures} tex`;
    }

    accumMs = 0;
    frameCount = 0;
    lastUpdateAt = now;
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    renderer.info.autoReset = prevAutoReset;
    el.remove();
  }

  return { beginFrame, endFrame, dispose };
}
