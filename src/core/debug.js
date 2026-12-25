/** @typedef {import('./contracts.js').DebugFlags} DebugFlags */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** @returns {DebugFlags & { demo: number|null }} */
export function parseDebug() {
  const q = new URLSearchParams(window.location.search);
  const date = q.get('date');
  const seedRaw = q.get('seed');
  const seed = seedRaw !== null && Number.isFinite(Number(seedRaw))
    ? Math.max(0, Math.min(500, Math.floor(Number(seedRaw))))
    : null;
  const demoRaw = q.get('demo');
  const demo = demoRaw !== null
    ? (demoRaw === '' ? 40 : (Number.isFinite(Number(demoRaw)) ? Math.max(0, Math.min(200, Math.floor(Number(demoRaw)))) : 40))
    : null;
  return {
    debug: q.has('debug'),
    seed,
    demo,
    dateKey: date && DATE_RE.test(date) ? date : null,
    module: q.get('module'),
  };
}

/**
 * Local calendar date key (never UTC), optionally overridden by ?date=.
 * @param {string|null} [override]
 */
export function todayKey(override = null) {
  if (override) return override;
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
