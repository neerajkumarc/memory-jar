/** STUB Phase 0 — Agent C replaces this file. */
export function getPageCapacity() { return 900; }

/** @param {any} entry */
export async function renderPage(entry) {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1480;
  canvas.height = 2100;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f6efe1';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#6c5d4e';
  ctx.font = '48px "Cormorant Garamond", serif';
  ctx.fillText(entry?.dateKey ?? '', 140, 190);
  ctx.fillStyle = '#332b23';
  ctx.font = '62px "Caveat", cursive';
  ctx.fillText((entry?.text ?? '').slice(0, 40), 140, 330);
  return canvas;
}
