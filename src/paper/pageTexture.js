/**
 * Memory Jar — A5 page canvas renderer & shared layout constants.
 *
 * Agent E's HTML editor/reader reads `PAGE` so the 200ms crossfade handoff
 * between the live DOM page and the 3D sheet texture is visually seamless.
 */

export const PAGE = Object.freeze({
  width: 1480,
  height: 2100,
  aspect: 1480 / 2100,
  marginX: 155,
  dateY: 185,
  dateSize: 44,
  ruleTop: 256,
  ruleGap: 84,
  textTop: 256,
  textBottomWithPhotos: 1260,
  textBottomNoPhotos: 1920,
  fontSize: 64,
  lineHeight: 84,
  photoAreaTop: 1320,
  photoAreaBottom: 1920,
});

const FONT_DATE = `500 ${PAGE.dateSize}px "Cormorant Garamond", Georgia, serif`;
const FONT_HAND = `400 ${PAGE.fontSize}px "Caveat", cursive`;

const CHARS_PER_LINE_EST = 43;

/** @type {HTMLImageElement | null} */
let cachedPaperImg = null;
/** @type {Promise<HTMLImageElement | null> | null} */
let paperImgPromise = null;
/** @type {HTMLCanvasElement | null} */
let cachedNoiseCanvas = null;
/** @type {HTMLCanvasElement | null} */
let cachedFiberCanvas = null;
/** @type {CanvasRenderingContext2D | null} */
let measureCtx = null;

/**
 * Approximate maximum character count that fits on one A5 page.
 * @param {number} [photoCount]
 * @returns {number}
 */
export function getPageCapacity(photoCount = 0) {
  const bottom = photoCount > 0 ? PAGE.textBottomWithPhotos : PAGE.textBottomNoPhotos;
  const maxLines = Math.floor((bottom - PAGE.textTop) / PAGE.lineHeight);
  return photoCount > 0 ? Math.round(maxLines * CHARS_PER_LINE_EST) : 900;
}

/**
 * Format a YYYY-MM-DD key into a calm local date label.
 * @param {string} dateKey
 * @returns {string}
 */
export function formatDateLabel(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return dateKey;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function getMeasureCtx() {
  if (!measureCtx && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 4;
    measureCtx = c.getContext('2d');
  }
  return measureCtx;
}

/**
 * Wrap text into lines fitting `maxWidth` using Canvas text measurement.
 * Preserves explicit newlines.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @returns {string[]}
 */
function wrapText(ctx, text, maxWidth) {
  if (!text) return [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  /** @type {string[]} */
  const lines = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      lines.push('');
      continue;
    }

    const words = para.split(/(\s+)/);
    let current = '';

    for (const token of words) {
      if (!token) continue;
      const candidate = current + token;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current.trim().length > 0) {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = token;
      }

      // Break a single very long word across lines if needed.
      while (current.length > 0 && ctx.measureText(current).width > maxWidth) {
        let lo = 1;
        let hi = current.length;
        let best = 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (ctx.measureText(current.slice(0, mid)).width <= maxWidth) {
            best = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        lines.push(current.slice(0, best));
        current = current.slice(best);
      }
    }

    if (current.length > 0) {
      lines.push(current.trimEnd());
    }
  }

  return lines;
}

/**
 * Measure whether an entry's text fits on the A5 page given its photo count.
 * @param {{ text?: string, photos?: any[] }} entry
 * @returns {{ fits: boolean, lines: string[], maxLines: number, lineCount: number, charLimit: number }}
 */
export function measurePage(entry) {
  const text = entry?.text ?? '';
  const photoCount = Array.isArray(entry?.photos) ? Math.min(entry.photos.length, 8) : 0;
  const textBottom = photoCount > 0 ? PAGE.textBottomWithPhotos : PAGE.textBottomNoPhotos;
  const maxLines = Math.floor((textBottom - PAGE.textTop) / PAGE.lineHeight);
  const maxWidth = PAGE.width - 2 * PAGE.marginX;
  const charLimit = getPageCapacity(photoCount);

  const ctx = getMeasureCtx();
  if (!ctx) {
    // Fallback if called outside browser
    const approxLines = text ? text.split('\n').flatMap((p) => {
      const chunks = [];
      for (let i = 0; i < Math.max(1, p.length); i += CHARS_PER_LINE_EST) {
        chunks.push(p.slice(i, i + CHARS_PER_LINE_EST));
      }
      return chunks;
    }) : [];
    return {
      fits: approxLines.length <= maxLines,
      lines: approxLines,
      maxLines,
      lineCount: approxLines.length,
      charLimit,
    };
  }

  ctx.font = FONT_HAND;
  const lines = wrapText(ctx, text, maxWidth);
  return {
    fits: lines.length <= maxLines,
    lines,
    maxLines,
    lineCount: lines.length,
    charLimit,
  };
}

function loadPaperImage() {
  if (cachedPaperImg) return Promise.resolve(cachedPaperImg);
  if (paperImgPromise) return paperImgPromise;

  paperImgPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedPaperImg = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = '/assets/paper/paper_color.jpg';
  });
  return paperImgPromise;
}

function getNoiseCanvas() {
  if (cachedNoiseCanvas) return cachedNoiseCanvas;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const nctx = c.getContext('2d');
  const imgData = nctx.createImageData(size, size);
  const d = imgData.data;

  // Deterministic LCG so paper grain is calm and consistent across renders.
  let seed = 133742;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = 238 + ((seed >>> 24) % 18) - 9;
    d[i] = v;
    d[i + 1] = v - 2;
    d[i + 2] = v - 6;
    d[i + 3] = 28;
  }
  nctx.putImageData(imgData, 0, 0);
  cachedNoiseCanvas = c;
  return c;
}

/**
 * Draw a cover-cropped ImageBitmap into a rectangle.
 */
function drawCover(ctx, bitmap, x, y, w, h) {
  const srcRatio = bitmap.width / bitmap.height;
  const dstRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = bitmap.width;
  let sh = bitmap.height;

  if (srcRatio > dstRatio) {
    sw = bitmap.height * dstRatio;
    sx = (bitmap.width - sw) / 2;
  } else {
    sh = bitmap.width / dstRatio;
    sy = (bitmap.height - sh) / 2;
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, x, y, w, h);
}

function getFiberCanvas() {
  if (cachedFiberCanvas) return cachedFiberCanvas;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const fctx = c.getContext('2d');

  // Deterministic LCG for organic, repeatable cotton/rag micro-fibers.
  let seed = 902107;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  fctx.lineCap = 'round';
  const fiberCount = 190;
  for (let i = 0; i < fiberCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 14;
    const angle = rand() * Math.PI * 2;
    const bend = (rand() - 0.5) * 3.5;

    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;
    const cx = x + dx * 0.5 - Math.sin(angle) * bend;
    const cy = y + dy * 0.5 + Math.cos(angle) * bend;

    const isIvory = rand() < 0.42;
    if (isIvory) {
      fctx.strokeStyle = `rgba(255, 250, 240, ${(0.18 + rand() * 0.22).toFixed(3)})`;
      fctx.lineWidth = 0.6 + rand() * 0.7;
    } else {
      fctx.strokeStyle = `rgba(148, 126, 102, ${(0.05 + rand() * 0.085).toFixed(3)})`;
      fctx.lineWidth = 0.5 + rand() * 0.65;
    }

    fctx.beginPath();
    fctx.moveTo(x, y);
    fctx.quadraticCurveTo(cx, cy, x + dx, y + dy);
    fctx.stroke();
  }

  // Tiny scattered rag/cotton specks
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.45 + rand() * 0.85;
    fctx.fillStyle = `rgba(136, 112, 88, ${(0.045 + rand() * 0.075).toFixed(3)})`;
    fctx.beginPath();
    fctx.arc(x, y, r, 0, Math.PI * 2);
    fctx.fill();
  }

  cachedFiberCanvas = c;
  return c;
}

/**
 * Draw barely perceptible pre-creased tri-fold memory lines at
 * y = H/3, y = 2H/3, and x = W/2 as warm-shadow/highlight hairline pairs.
 * @param {CanvasRenderingContext2D} ctx
 */
function drawPreCreases(ctx) {
  const w = PAGE.width;
  const h = PAGE.height;
  const ys = [h / 3, (h * 2) / 3];
  const xMid = w / 2;

  ctx.save();
  for (const y of ys) {
    // Soft valley shadow
    const grad = ctx.createLinearGradient(0, y - 5, 0, y + 6);
    grad.addColorStop(0, 'rgba(128, 104, 78, 0)');
    grad.addColorStop(0.45, 'rgba(128, 104, 78, 0.055)');
    grad.addColorStop(0.58, 'rgba(255, 250, 240, 0.065)');
    grad.addColorStop(1, 'rgba(255, 250, 240, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - 5, w, 11);

    // Hairline shadow + highlight pair
    ctx.strokeStyle = 'rgba(124, 100, 74, 0.075)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y - 0.6);
    ctx.lineTo(w, y - 0.6);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 251, 243, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.8);
    ctx.lineTo(w, y + 0.8);
    ctx.stroke();
  }

  // Faint vertical half-fold crease
  const vGrad = ctx.createLinearGradient(xMid - 5, 0, xMid + 6, 0);
  vGrad.addColorStop(0, 'rgba(128, 104, 78, 0)');
  vGrad.addColorStop(0.45, 'rgba(128, 104, 78, 0.04)');
  vGrad.addColorStop(0.58, 'rgba(255, 250, 240, 0.05)');
  vGrad.addColorStop(1, 'rgba(255, 250, 240, 0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(xMid - 5, 0, 11, h);

  ctx.strokeStyle = 'rgba(124, 100, 74, 0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xMid - 0.6, 0);
  ctx.lineTo(xMid - 0.6, h);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 251, 243, 0.11)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xMid + 0.8, 0);
  ctx.lineTo(xMid + 0.8, h);
  ctx.stroke();
  ctx.restore();
}

/**
 * Subtle deckle/aging warmth along the outer border of the sheet.
 * @param {CanvasRenderingContext2D} ctx
 */
function drawEdgeWarmth(ctx) {
  const w = PAGE.width;
  const h = PAGE.height;
  const edge = 96;

  ctx.save();
  // Top edge
  let g = ctx.createLinearGradient(0, 0, 0, edge);
  g.addColorStop(0, 'rgba(148, 118, 86, 0.095)');
  g.addColorStop(1, 'rgba(148, 118, 86, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, edge);

  // Bottom edge (slightly warmer)
  g = ctx.createLinearGradient(0, h, 0, h - edge);
  g.addColorStop(0, 'rgba(138, 108, 76, 0.115)');
  g.addColorStop(1, 'rgba(138, 108, 76, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, h - edge, w, edge);

  // Left edge
  g = ctx.createLinearGradient(0, 0, edge, 0);
  g.addColorStop(0, 'rgba(144, 114, 82, 0.09)');
  g.addColorStop(1, 'rgba(144, 114, 82, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, edge, h);

  // Right edge
  g = ctx.createLinearGradient(w, 0, w - edge, 0);
  g.addColorStop(0, 'rgba(144, 114, 82, 0.095)');
  g.addColorStop(1, 'rgba(144, 114, 82, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(w - edge, 0, edge, h);
  ctx.restore();
}

/**
 * Draw a translucent masking-tape strip centered at (0, 0) rotated by `angle`.
 */
function drawTapeStrip(ctx, x, y, w, h, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  grad.addColorStop(0, 'rgba(232, 219, 192, 0.62)');
  grad.addColorStop(0.5, 'rgba(237, 226, 202, 0.74)');
  grad.addColorStop(1, 'rgba(230, 216, 188, 0.60)');

  ctx.fillStyle = grad;
  ctx.shadowColor = 'rgba(56, 40, 24, 0.13)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 1.5;
  ctx.fillRect(-w / 2, -h / 2, w, h);

  // Faint fibrous sheen along the matte tape
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
  ctx.restore();
}

/**
 * Draw up to 3 polaroid-style taped photo prints in the bottom photo area.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ blob: Blob }[]} photos
 */
async function drawPhotos(ctx, photos) {
  const list = photos.slice(0, 8);
  const count = list.length;
  if (count === 0) return;

  const areaTop = PAGE.photoAreaTop;
  const areaBottom = PAGE.photoAreaBottom;
  const areaHeight = areaBottom - areaTop;
  const centerY = areaTop + areaHeight / 2;
  const maxInnerW = PAGE.width - 2 * PAGE.marginX;

  /** @type {{ cx: number, cy: number, frameW: number, frameH: number, rot: number }[]} */
  let slots;
  if (count === 1) {
    const frameH = Math.min(540, areaHeight - 50);
    const frameW = Math.round(frameH * 0.92);
    slots = [{ cx: PAGE.width / 2, cy: centerY, frameW, frameH, rot: -0.025 }];
  } else if (count === 2) {
    const frameW = Math.min(480, Math.floor((maxInnerW - 70) / 2));
    const frameH = Math.min(520, areaHeight - 60);
    const gap = 58;
    slots = [
      { cx: PAGE.width / 2 - frameW / 2 - gap / 2, cy: centerY - 6, frameW, frameH, rot: -0.04 },
      { cx: PAGE.width / 2 + frameW / 2 + gap / 2, cy: centerY + 10, frameW, frameH, rot: 0.032 },
    ];
  } else if (count === 3) {
    const frameW = Math.min(380, Math.floor((maxInnerW - 56) / 3));
    const frameH = Math.min(440, areaHeight - 90);
    const gap = 28;
    slots = [
      { cx: PAGE.width / 2 - frameW - gap, cy: centerY + 14, frameW, frameH, rot: -0.055 },
      { cx: PAGE.width / 2, cy: centerY - 14, frameW, frameH, rot: 0.015 },
      { cx: PAGE.width / 2 + frameW + gap, cy: centerY + 16, frameW, frameH, rot: 0.048 },
    ];
  } else {
    const cols = 4;
    const rows = 2;
    const gapX = 22;
    const gapY = 24;
    const frameW = Math.min(280, Math.floor((maxInnerW - gapX * (cols - 1)) / cols));
    const frameH = Math.min(275, Math.floor((areaHeight - gapY) / rows));
    const rowWidth = (n) => n * frameW + (n - 1) * gapX;
    slots = [];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const itemsInRow = r === 0 ? Math.min(cols, count) : count - cols;
      const startX = PAGE.width / 2 - rowWidth(itemsInRow) / 2 + frameW / 2;
      const cy = areaTop + frameH / 2 + r * (frameH + gapY) + 12;
      const tilt = ((i % 2 === 0 ? -1 : 1) * (0.022 + (i % 3) * 0.012));
      slots.push({ cx: startX + c * (frameW + gapX), cy, frameW, frameH, rot: tilt });
    }
  }

  // Sort a shallow copy by explicit stacking order `z` (falling back to original array index)
  const ordered = list
    .map((photo, origIdx) => ({ photo, origIdx, z: typeof photo?.z === 'number' && Number.isFinite(photo.z) ? photo.z : origIdx }))
    .sort((a, b) => (a.z - b.z) || (a.origIdx - b.origIdx));

  for (let i = 0; i < count; i++) {
    const { photo, origIdx } = ordered[i];
    const defaultSlot = slots[origIdx] ?? slots[i];
    // Honor user's custom drag/resize placement { x, y, scale, rot } if saved!
    // Clamp out-of-range coordinates (e.g. unmigrated legacy pixels) for display only without mutating the record.
    const hasCustom = typeof photo?.x === 'number' && typeof photo?.y === 'number' && typeof photo?.scale === 'number';
    const dispX = hasCustom ? Math.max(0.12, Math.min(0.88, photo.x)) : 0;
    const dispY = hasCustom ? Math.max(0.12, Math.min(0.90, photo.y)) : 0;
    const customW = hasCustom ? Math.round(photo.scale * PAGE.width) : defaultSlot.frameW;
    const customH = hasCustom ? Math.round(customW * 0.90) : defaultSlot.frameH;
    const slot = hasCustom
      ? {
          cx: dispX * PAGE.width,
          cy: dispY * PAGE.height,
          frameW: customW,
          frameH: customH,
          rot: (typeof photo.rot === 'number' ? photo.rot : 0) * Math.PI / 180,
        }
      : defaultSlot;
    if (!photo?.blob) continue;

    /** @type {ImageBitmap | null} */
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(photo.blob);
    } catch {
      continue;
    }

    const padSide = 18;
    const padTop = 18;
    const padBottom = 56;
    const imgW = slot.frameW - padSide * 2;
    const imgH = slot.frameH - padTop - padBottom;

    ctx.save();
    ctx.translate(slot.cx, slot.cy);
    ctx.rotate(slot.rot);

    // Subtle curled polaroid ambient + offset lift drop shadow
    ctx.shadowColor = 'rgba(48, 36, 24, 0.18)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#fcf8ef';
    ctx.fillRect(-slot.frameW / 2, -slot.frameH / 2, slot.frameW, slot.frameH);

    // Subtle secondary contact edge shadow
    ctx.shadowColor = 'rgba(48, 36, 24, 0.12)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#fcf8ef';
    ctx.fillRect(-slot.frameW / 2, -slot.frameH / 2, slot.frameW, slot.frameH);

    // Reset shadow before inner border & photo
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;

    // Thin warm-white paper border line
    ctx.strokeStyle = 'rgba(130, 114, 94, 0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-slot.frameW / 2, -slot.frameH / 2, slot.frameW, slot.frameH);

    // Image inset
    const ix = -slot.frameW / 2 + padSide;
    const iy = -slot.frameH / 2 + padTop;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix, iy, imgW, imgH);
    ctx.clip();
    drawCover(ctx, bitmap, ix, iy, imgW, imgH);
    ctx.restore();

    // Very soft inner photo frame edge
    ctx.strokeStyle = 'rgba(48, 36, 24, 0.10)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ix, iy, imgW, imgH);

    // Translucent masking tape at top corners
    const tapeW = count === 3 ? 66 : 82;
    const tapeH = 26;
    drawTapeStrip(ctx, -slot.frameW / 2 + 12, -slot.frameH / 2 + 6, tapeW, tapeH, -0.62);
    drawTapeStrip(ctx, slot.frameW / 2 - 12, -slot.frameH / 2 + 6, tapeW, tapeH, 0.58);

    ctx.restore();
    bitmap.close();
  }
}

/**
 * Ping-pong between two backing 1480 x 2100 canvases instead of allocating a fresh
 * ~12.4 MB RGBA canvas on every renderPage() call (avoids colliding idleSheet & animSheet).
 * @returns {HTMLCanvasElement}
 */
const pageBackCanvases = [null, null];
let pageBackIdx = 0;
function getPageBackCanvas() {
  const idx = pageBackIdx;
  pageBackIdx = 1 - pageBackIdx;
  if (!pageBackCanvases[idx]) {
    const c = document.createElement('canvas');
    c.width = PAGE.width;
    c.height = PAGE.height;
    pageBackCanvases[idx] = c;
  }
  return pageBackCanvases[idx];
}

/**
 * Render an entry onto a 1480 x 2100 HTMLCanvasElement (reused backing canvas).
 * @param {import('../core/contracts.js').Entry} entry
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderPage(entry) {
  await Promise.allSettled([
    document.fonts.load('500 46px "Cormorant Garamond"'),
    document.fonts.load('400 56px "Caveat"'),
  ]);

  const canvas = getPageBackCanvas();
  const ctx = canvas.getContext('2d');
  // The reused canvas may still carry the previous page's drawing state.
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 1) Warm uncoated cotton/rag paper base
  ctx.fillStyle = '#f5ede0';
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);

  // 2) Subtle paper photo texture blended delicately (cached, optional)
  const paperImg = await loadPaperImage();
  if (paperImg) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(paperImg, 0, 0, PAGE.width, PAGE.height);
    ctx.restore();
  }

  // 3) Subtle tiled grain noise
  const noise = getNoiseCanvas();
  const pattern = ctx.createPattern(noise, 'repeat');
  if (pattern) {
    ctx.save();
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, PAGE.width, PAGE.height);
    ctx.restore();
  }

  // 4) Procedural cotton fiber flecks
  const fibers = getFiberCanvas();
  const fiberPattern = ctx.createPattern(fibers, 'repeat');
  if (fiberPattern) {
    ctx.save();
    ctx.fillStyle = fiberPattern;
    ctx.fillRect(0, 0, PAGE.width, PAGE.height);
    ctx.restore();
  }

  // 5) Soft edge deckle/aging warmth + gentle radial vignette
  drawEdgeWarmth(ctx);
  const vignette = ctx.createRadialGradient(
    PAGE.width / 2,
    PAGE.height / 2,
    PAGE.width * 0.42,
    PAGE.width / 2,
    PAGE.height / 2,
    PAGE.height * 0.68,
  );
  vignette.addColorStop(0, 'rgba(245, 237, 224, 0)');
  vignette.addColorStop(1, 'rgba(138, 112, 82, 0.09)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);

  // 6) Barely perceptible pre-creased tri-fold memory lines
  drawPreCreases(ctx);

  const photos = Array.isArray(entry?.photos) ? entry.photos.slice(0, 8) : [];
  const hasPhotos = photos.length > 0;
  const textBottom = hasPhotos ? PAGE.textBottomWithPhotos : PAGE.textBottomNoPhotos;

  // 7) Faint ruled lines absorbed via multiply
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.strokeStyle = 'rgba(150, 128, 102, 0.25)';
  ctx.lineWidth = 1.6;
  const lastRuleY = hasPhotos ? PAGE.textBottomWithPhotos + 18 : PAGE.textBottomNoPhotos + 18;
  for (let y = PAGE.ruleTop; y <= lastRuleY; y += PAGE.ruleGap) {
    ctx.beginPath();
    ctx.moveTo(PAGE.marginX - 10, y);
    ctx.lineTo(PAGE.width - PAGE.marginX + 10, y);
    ctx.stroke();
  }
  ctx.restore();

  // 8) Date label at top absorbed into fibers via multiply
  const dateLabel = formatDateLabel(entry?.dateKey ?? '');
  if (dateLabel) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.font = FONT_DATE;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(108, 93, 78, 0.09)';
    ctx.fillText(dateLabel, PAGE.marginX + 0.5, PAGE.dateY + 0.5);
    ctx.fillStyle = 'rgba(108, 93, 78, 0.90)';
    ctx.fillText(dateLabel, PAGE.marginX, PAGE.dateY);
    ctx.restore();
  }

  // 9) Handwriting body text absorbed into paper fibers (multiply + micro bleed)
  const maxWidth = PAGE.width - 2 * PAGE.marginX;
  const maxLines = Math.floor((textBottom - PAGE.textTop) / PAGE.lineHeight);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.font = FONT_HAND;
  ctx.textBaseline = 'middle';

  const lines = wrapText(ctx, entry?.text ?? '', maxWidth);
  const count = Math.min(lines.length, maxLines);
  for (let i = 0; i < count; i++) {
    const lineY = PAGE.textTop + i * PAGE.lineHeight + PAGE.lineHeight * 0.5;
    // Soft ink bleed pass
    ctx.fillStyle = 'rgba(47, 39, 32, 0.10)';
    ctx.fillText(lines[i], PAGE.marginX + 0.6, lineY + 0.6);
    // Primary charcoal-sepia ink
    ctx.fillStyle = 'rgba(47, 39, 32, 0.91)';
    ctx.fillText(lines[i], PAGE.marginX, lineY);
  }
  ctx.restore();

  // 10) Polaroid-style taped photos
  if (hasPhotos) {
    await drawPhotos(ctx, photos);
  }

  return canvas;
}
