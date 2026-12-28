/**
 * Telegram-style particle disintegration ("Thanos snap" / dust breeze) for a memory paper sheet.
 * Keeps the untouched sheet razor-sharp using destination-out holes right as each particle detaches.
 */

function pseudoNoise(x, y) {
  return (
    Math.sin(x * 0.041 + y * 0.023) * 0.45
    + Math.cos(x * 0.019 - y * 0.057) * 0.35
    + Math.sin((x + y) * 0.083) * 0.20
  );
}

/**
 * Disintegrate a rendered page canvas starting from its exact screen rectangle.
 * @param {{
 *   pageCanvas: HTMLCanvasElement,
 *   rect: DOMRect,
 *   root: HTMLElement,
 *   duration?: number,
 * }} opts
 * @returns {Promise<void>}
 */
export function disintegratePage({ pageCanvas, rect, root, duration = 1350 }) {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const w = Math.max(40, Math.round(rect.width));
  const h = Math.max(40, Math.round(rect.height));

  // Offscreen copy of the intact sheet at CSS pixel resolution for fast sharp compositing & punching
  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = w;
  sheetCanvas.height = h;
  const sCtx = sheetCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return Promise.resolve();
  // Preserve pageCanvas aspect ratio on tall mobile screens (fill cream paper margin beneath)
  sCtx.fillStyle = '#f5ede0';
  sCtx.fillRect(0, 0, w, h);
  const srcAspect = pageCanvas.width / Math.max(1, pageCanvas.height);
  const dstAspect = w / Math.max(1, h);
  if (Math.abs(srcAspect - dstAspect) < 0.04) {
    sCtx.drawImage(pageCanvas, 0, 0, w, h);
  } else {
    const drawW = w;
    const drawH = Math.min(h, Math.round(drawW / srcAspect));
    sCtx.drawImage(pageCanvas, 0, 0, drawW, drawH);
  }

  const imgData = sCtx.getImageData(0, 0, w, h).data;

  // Dynamic step so particle density looks lush on both mobile & desktop while staying silky at 60fps
  const targetParticles = vw < 768 ? 2600 : 3800;
  const step = Math.max(4, Math.round(Math.sqrt((w * h) / targetParticles)));

  // Build particle cloud covering the entire page
  const particles = [];
  const waveSpan = duration * 0.56;

  for (let sy = 0; sy < h; sy += step) {
    for (let sx = 0; sx < w; sx += step) {
      const sampleX = Math.min(w - 1, sx + (step >> 1));
      const sampleY = Math.min(h - 1, sy + (step >> 1));
      const idx = (sampleY * w + sampleX) * 4;
      const a = imgData[idx + 3];
      if (a < 20) continue;

      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];

      // Organic diagonal sweep from bottom-left -> top-right with wavy dust edge
      const nx = sx / w;
      const ny = 1 - sy / h;
      const noise = pseudoNoise(sx, sy);
      const jitter = (Math.random() - 0.5) * 0.14;
      const waveT = Math.max(0, Math.min(1, nx * 0.58 + ny * 0.42 + noise * 0.13 + jitter));
      const delay = waveT * waveSpan;

      const angle = -0.35 + (Math.random() - 0.5) * 1.15; // gentle drift upward & right
      const speed = 38 + Math.random() * 145;
      const life = 460 + Math.random() * 480;
      const size = step * (0.48 + Math.random() * 0.58);

      // Slight ink/paper dust boost so darker handwriting specks read crisply as they scatter
      const isDark = (r + g + b) < 340;

      particles.push({
        sx,
        sy,
        x: rect.left + sx + (Math.random() - 0.5) * step * 0.5,
        y: rect.top + sy + (Math.random() - 0.5) * step * 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18 - Math.random() * 48,
        swirlFreq: 2.2 + Math.random() * 4.0,
        swirlPhase: Math.random() * Math.PI * 2,
        swirlAmp: 8 + Math.random() * 26,
        size,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 7.0,
        delay,
        life,
        r,
        g,
        b,
        isDark,
        spawned: false,
      });
    }
  }

  // Add subtle golden dust shimmer flecks that burst along the eroding edge
  const sparkleCount = Math.min(260, Math.round(particles.length * 0.08));
  for (let i = 0; i < sparkleCount; i++) {
    const sx = Math.random() * w;
    const sy = Math.random() * h;
    const nx = sx / w;
    const ny = 1 - sy / h;
    const waveT = Math.max(0, Math.min(1, nx * 0.58 + ny * 0.42 + pseudoNoise(sx, sy) * 0.13));
    particles.push({
      sx,
      sy,
      x: rect.left + sx,
      y: rect.top + sy,
      vx: 30 + Math.random() * 140,
      vy: -30 - Math.random() * 90,
      swirlFreq: 3.0 + Math.random() * 3.5,
      swirlPhase: Math.random() * Math.PI * 2,
      swirlAmp: 12 + Math.random() * 30,
      size: 1.5 + Math.random() * 2.2,
      rot: 0,
      rotSpeed: 0,
      delay: waveT * waveSpan,
      life: 420 + Math.random() * 480,
      r: 255,
      g: 238,
      b: 205,
      isDark: false,
      sparkle: true,
      spawned: true, // sparkles don't punch extra holes in sheetCanvas
    });
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'mj-disintegrate-canvas';
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:45;';
  root.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return Promise.resolve();
  }
  ctx.scale(dpr, dpr);

  return new Promise((resolve) => {
    const start = performance.now();
    let maxEnd = waveSpan + 950;
    for (const p of particles) {
      const end = p.delay + p.life;
      if (end > maxEnd) maxEnd = end;
    }

    let rafId = 0;

    function frame(now) {
      const elapsed = now - start;
      ctx.clearRect(0, 0, vw, vh);

      // Punch holes in the intact sheet for particles whose dissolve wave just arrived
      let punchedAny = false;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!p.spawned && elapsed >= p.delay) {
          p.spawned = true;
          if (!punchedAny) {
            sCtx.save();
            sCtx.globalCompositeOperation = 'destination-out';
            sCtx.fillStyle = '#000';
            punchedAny = true;
          }
          // Slightly oversized fill avoids hairline grid seams on the eroding edge
          sCtx.fillRect(p.sx - 1, p.sy - 1, step + 2, step + 2);
        }
      }
      if (punchedAny) sCtx.restore();

      // Draw surviving sharp sheet (disappears cleanly once the wave passes)
      if (elapsed < waveSpan + 80) {
        ctx.drawImage(sheetCanvas, rect.left, rect.top, w, h);
      }

      // Draw active drifting dust particles
      let alive = false;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const age = elapsed - p.delay;
        if (age < 0 || age > p.life) {
          if (age < 0) alive = true;
          continue;
        }
        alive = true;
        const u = age / p.life;
        const tSec = age * 0.001;

        // Smooth breeze acceleration with organic curl sway
        const easeOut = 1 - Math.pow(1 - u, 2.2);
        const px = p.x + p.vx * easeOut * 0.85 + Math.sin(tSec * p.swirlFreq + p.swirlPhase) * p.swirlAmp * u;
        const py = p.y + p.vy * easeOut * 0.85 - 24 * u * u + Math.cos(tSec * p.swirlFreq * 0.8 + p.swirlPhase) * p.swirlAmp * 0.4 * u;

        const fade = p.sparkle
          ? Math.sin(u * Math.PI) * 0.85
          : Math.pow(1 - u, 1.45) * (p.isDark ? 0.96 : 0.9);
        const sz = p.size * (p.sparkle ? (1 - u * 0.35) : (1 - u * 0.62));
        if (sz <= 0.25 || fade <= 0.01) continue;

        ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${fade.toFixed(3)})`;
        if (p.sparkle) {
          ctx.beginPath();
          ctx.arc(px, py, sz * 0.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(p.rot + p.rotSpeed * tSec);
          ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz);
          ctx.restore();
        }
      }

      if (alive && elapsed < maxEnd + 60) {
        rafId = requestAnimationFrame(frame);
      } else {
        if (rafId) cancelAnimationFrame(rafId);
        canvas.remove();
        resolve();
      }
    }

    rafId = requestAnimationFrame(frame);
  });
}

function wrapCanvasLines(ctx, text, maxWidth) {
  if (!text) return [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    if (!para.length) {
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
      } else if (current.trim().length > 0) {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        let chunk = '';
        for (const ch of token) {
          if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
    if (current.length > 0) lines.push(current);
  }
  return lines;
}

/**
 * Telegram-style dust disintegration for ONLY the written text & attached photos,
 * leaving the ruled cream paper sheet completely intact underneath.
 * @param {{
 *   pageEl: HTMLElement,
 *   textarea: HTMLTextAreaElement,
 *   photosWrap: HTMLElement,
 *   root: HTMLElement,
 *   duration?: number,
 * }} opts
 * @returns {Promise<void>}
 */
export function disintegrateDraftContent({ pageEl, textarea, photosWrap, root, duration = 1200 }) {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const pageRect = pageEl.getBoundingClientRect();
  const taRect = textarea.getBoundingClientRect();
  const w = Math.max(40, Math.round(pageRect.width));
  const h = Math.max(40, Math.round(pageRect.height));

  // Transparent canvas containing ONLY the ink text and attached Polaroid photos
  const contentCanvas = document.createElement('canvas');
  contentCanvas.width = w;
  contentCanvas.height = h;
  const sCtx = contentCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return Promise.resolve();

  // 1) Draw visible handwritten text from textarea
  const cs = window.getComputedStyle(textarea);
  const fontSize = parseFloat(cs.fontSize) || 25;
  const lineH = parseFloat(cs.lineHeight) || (fontSize * 1.28);
  const padL = parseFloat(cs.paddingLeft) || 0;
  const padR = parseFloat(cs.paddingRight) || 0;
  const padT = parseFloat(cs.paddingTop) || 0;
  const maxWidth = Math.max(20, textarea.clientWidth - padL - padR);
  const offsetX = taRect.left - pageRect.left + padL;
  const offsetY = taRect.top - pageRect.top + padT - textarea.scrollTop;

  sCtx.save();
  sCtx.beginPath();
  sCtx.rect(
    taRect.left - pageRect.left,
    taRect.top - pageRect.top,
    taRect.width,
    taRect.height,
  );
  sCtx.clip();
  sCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  sCtx.fillStyle = textarea.disabled ? '#2f2720' : (cs.color || '#2f2720');
  sCtx.textBaseline = 'middle';
  const lines = wrapCanvasLines(sCtx, textarea.value || '', maxWidth);
  for (let i = 0; i < lines.length; i++) {
    const y = offsetY + i * lineH + lineH * 0.5;
    if (y < -lineH || y > h + lineH) continue;
    if (lines[i]) sCtx.fillText(lines[i], offsetX, y);
  }
  sCtx.restore();

  // 2) Draw attached Polaroid photos (card + tape + image) at their exact screen transforms
  const frames = photosWrap.querySelectorAll('.mj-polaroid');
  for (const frame of frames) {
    const img = frame.querySelector('img');
    const fr = frame.getBoundingClientRect();
    const cx = fr.left - pageRect.left + fr.width * 0.5;
    const cy = fr.top - pageRect.top + fr.height * 0.5;
    const tiltDeg = parseFloat(frame.style.getPropertyValue('--tilt')) || 0;
    const rad = (tiltDeg * Math.PI) / 180;
    const fw = frame.offsetWidth || fr.width;
    const fh = frame.offsetHeight || fr.height;

    sCtx.save();
    sCtx.translate(cx, cy);
    sCtx.rotate(rad);
    // Polaroid cream card
    sCtx.fillStyle = '#fbf7ef';
    sCtx.fillRect(-fw * 0.5, -fh * 0.5, fw, fh);
    if (img && img.complete && img.naturalWidth > 0) {
      const fcs = window.getComputedStyle(frame);
      const pl = parseFloat(fcs.paddingLeft) || 4;
      const pr = parseFloat(fcs.paddingRight) || 4;
      const pt = parseFloat(fcs.paddingTop) || 4;
      const iw = Math.max(1, fw - pl - pr);
      const ih = Math.max(1, img.offsetHeight || (iw * 0.75));
      // object-fit: cover crop
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const boxAspect = iw / ih;
      let sx = 0; let sy = 0; let sw = img.naturalWidth; let sh = img.naturalHeight;
      if (imgAspect > boxAspect) {
        sw = sh * boxAspect;
        sx = (img.naturalWidth - sw) * 0.5;
      } else {
        sh = sw / boxAspect;
        sy = (img.naturalHeight - sh) * 0.5;
      }
      sCtx.drawImage(img, sx, sy, sw, sh, -fw * 0.5 + pl, -fh * 0.5 + pt, iw, ih);
    }
    // Washi tape strip
    sCtx.fillStyle = 'rgba(235, 224, 198, 0.8)';
    sCtx.fillRect(-fw * 0.22, -fh * 0.5 - 4, fw * 0.44, 8);
    sCtx.restore();
  }

  // Count opaque pixels to pick a crisp fine step without hurting framerate
  const imgData = sCtx.getImageData(0, 0, w, h).data;
  const maxParticles = vw < 768 ? 2800 : 4000;
  let step = 3;
  let solidCount = 0;
  for (let sy = 0; sy < h; sy += step) {
    for (let sx = 0; sx < w; sx += step) {
      if (imgData[(sy * w + sx) * 4 + 3] > 28) solidCount++;
    }
  }
  if (solidCount > maxParticles) {
    step = Math.max(3, Math.ceil(step * Math.sqrt(solidCount / maxParticles)));
  }

  const particles = [];
  const waveSpan = duration * 0.52;

  for (let sy = 0; sy < h; sy += step) {
    for (let sx = 0; sx < w; sx += step) {
      const idx = (sy * w + sx) * 4;
      const a = imgData[idx + 3];
      if (a < 28) continue;

      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];

      const nx = sx / w;
      const ny = 1 - sy / h;
      const noise = pseudoNoise(sx, sy);
      const jitter = (Math.random() - 0.5) * 0.14;
      const waveT = Math.max(0, Math.min(1, nx * 0.55 + ny * 0.45 + noise * 0.13 + jitter));
      const delay = waveT * waveSpan;

      const angle = -0.35 + (Math.random() - 0.5) * 1.1;
      const speed = 34 + Math.random() * 130;
      const life = 440 + Math.random() * 440;
      const size = Math.max(1.8, step * (0.55 + Math.random() * 0.65));

      particles.push({
        sx,
        sy,
        x: pageRect.left + sx,
        y: pageRect.top + sy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 16 - Math.random() * 44,
        swirlFreq: 2.2 + Math.random() * 4.0,
        swirlPhase: Math.random() * Math.PI * 2,
        swirlAmp: 8 + Math.random() * 24,
        size,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 7.0,
        delay,
        life,
        r,
        g,
        b,
        alphaScale: a / 255,
        spawned: false,
      });
    }
  }

  if (particles.length === 0) return Promise.resolve();

  const canvas = document.createElement('canvas');
  canvas.className = 'mj-disintegrate-canvas';
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:45;';
  root.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return Promise.resolve();
  }
  ctx.scale(dpr, dpr);

  return new Promise((resolve) => {
    const start = performance.now();
    let maxEnd = waveSpan + 900;
    for (const p of particles) {
      const end = p.delay + p.life;
      if (end > maxEnd) maxEnd = end;
    }

    let rafId = 0;

    function frame(now) {
      const elapsed = now - start;
      ctx.clearRect(0, 0, vw, vh);

      let punchedAny = false;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!p.spawned && elapsed >= p.delay) {
          p.spawned = true;
          if (!punchedAny) {
            sCtx.save();
            sCtx.globalCompositeOperation = 'destination-out';
            sCtx.fillStyle = '#000';
            punchedAny = true;
          }
          sCtx.fillRect(p.sx - 1, p.sy - 1, step + 2, step + 2);
        }
      }
      if (punchedAny) sCtx.restore();

      if (elapsed < waveSpan + 80) {
        ctx.drawImage(contentCanvas, pageRect.left, pageRect.top, w, h);
      }

      let alive = false;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const age = elapsed - p.delay;
        if (age < 0 || age > p.life) {
          if (age < 0) alive = true;
          continue;
        }
        alive = true;
        const u = age / p.life;
        const tSec = age * 0.001;
        const easeOut = 1 - Math.pow(1 - u, 2.2);
        const px = p.x + p.vx * easeOut * 0.85 + Math.sin(tSec * p.swirlFreq + p.swirlPhase) * p.swirlAmp * u;
        const py = p.y + p.vy * easeOut * 0.85 - 22 * u * u + Math.cos(tSec * p.swirlFreq * 0.8 + p.swirlPhase) * p.swirlAmp * 0.4 * u;
        const fade = Math.pow(1 - u, 1.45) * 0.94 * p.alphaScale;
        const sz = p.size * (1 - u * 0.58);
        if (sz <= 0.25 || fade <= 0.01) continue;

        ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${fade.toFixed(3)})`;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot + p.rotSpeed * tSec);
        ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz);
        ctx.restore();
      }

      if (alive && elapsed < maxEnd + 60) {
        rafId = requestAnimationFrame(frame);
      } else {
        if (rafId) cancelAnimationFrame(rafId);
        canvas.remove();
        resolve();
      }
    }

    rafId = requestAnimationFrame(frame);
  });
}
