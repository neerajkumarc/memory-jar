const STORAGE_KEY = 'memory-jar:muted';

const SOUND_FILES = Object.freeze({
  paper_fold: '/assets/sound/paper_fold.mp3',
  paper_open: '/assets/sound/paper_open.mp3',
  paper_grab: '/assets/sound/paper_grab.mp3',
  paper_settle: '/assets/sound/paper_settle.mp3',
  lid_open: '/assets/sound/lid_open.mp3',
  lid_close: '/assets/sound/lid_close.mp3',
  cupboard_open: '/assets/sound/cupboard_open.mp3',
  cupboard_close: '/assets/sound/cupboard_close.mp3',
  glass_clink: '/assets/sound/glass_clink.mp3',
  lamp_on: '/assets/sound/lamp_on.mp3',
  lamp_off: '/assets/sound/lamp_off.mp3',
});

/** Single calm looping background piano track */
const AMBIENT_TRACKS = Object.freeze([
  '/assets/sound/bg_music.mp3',
]);

const DEFAULT_VOLUME = Object.freeze({
  paper_fold: 0.48,
  paper_open: 0.50,
  paper_grab: 0.55,
  paper_settle: 0.45,
  lid_open: 0.48,
  lid_close: 0.5,
  cupboard_open: 0.42,
  cupboard_close: 0.44,
  glass_clink: 0.36,
  lamp_on: 0.55,
  lamp_off: 0.55,
  ambient: 0.5,
});

function readMutedPref() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMutedPref(muted) {
  try {
    window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  import('../data/storage.js')
    .then(({ getStorage }) => getStorage().settings?.set?.(STORAGE_KEY, muted ? '1' : '0'))
    .catch(() => { /* ignore when storage module unavailable */ });
}

let unlocked = false;
let muted = readMutedPref();
/** @type {Map<string, HTMLAudioElement>} */
const cache = new Map();
// Reusable cloned SFX nodes (one per sound) to cap <audio> allocations.
const sfxPool = new Map();
/** @type {HTMLAudioElement | null} */
let ambientAudio = null;
const chosenTrack = AMBIENT_TRACKS[Math.floor(Math.random() * AMBIENT_TRACKS.length)];
let pausedByBackground = false;
let unlockBound = false;

function startRoomToneIfAllowed() {
  if (muted || !unlocked || pausedByBackground || typeof Audio === 'undefined') return;
  try {
    if (!ambientAudio) {
      ambientAudio = new Audio(chosenTrack);
      ambientAudio.loop = true;
      ambientAudio.preload = 'auto';
      ambientAudio.volume = DEFAULT_VOLUME.ambient;
    }
    if (ambientAudio.paused) {
      const p = ambientAudio.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {
    // ignore media errors
  }
}

function stopRoomTone() {
  if (!ambientAudio) return;
  try {
    ambientAudio.pause();
  } catch {
    // ignore
  }
}

function ensureUnlocked() {
  unlocked = true;
  if (unlockBound) {
    window.removeEventListener('pointerdown', ensureUnlocked);
    window.removeEventListener('keydown', ensureUnlocked);
    window.removeEventListener('touchstart', ensureUnlocked);
    unlockBound = false;
  }
  startRoomToneIfAllowed();
}

function bindUnlockListeners() {
  if (unlocked || unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  window.addEventListener('pointerdown', ensureUnlocked, { passive: true });
  window.addEventListener('keydown', ensureUnlocked, { passive: true });
  window.addEventListener('touchstart', ensureUnlocked, { passive: true });
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (ambientAudio && !ambientAudio.paused) ambientAudio.pause();
    } else {
      startRoomToneIfAllowed();
    }
  });
}

bindUnlockListeners();

// On native launch, hydrate muted preference from @capacitor/preferences so it stays authoritative
import('../data/storage.js')
  .then(async ({ isNative, getStorage }) => {
    if (!isNative()) return;
    const saved = await getStorage().settings?.get?.(STORAGE_KEY);
    if (saved === '1' || saved === '0') {
      muted = saved === '1';
      if (muted) stopRoomTone();
    }
  })
  .catch(() => {});

/**
 * Play a named CC0 foley sound after first user interaction.
 * Silently swallows autoplay errors.
 * @param {keyof typeof SOUND_FILES | string} name
 * @param {number} [volume]
 */
export function play(name, volume) {
  if (muted || !unlocked) return;
  const src = SOUND_FILES[name];
  if (!src) return;

  try {
    let base = cache.get(name);
    if (!base) {
      base = new Audio(src);
      base.preload = 'auto';
      cache.set(name, base);
    }
    // Pool/cap the cloned SFX nodes: reuse a single clone per sound instead of
    // allocating a new <audio> on every play().
    let audio = sfxPool.get(name);
    if (!audio) {
      audio = /** @type {HTMLAudioElement} */ (base.cloneNode(true));
      sfxPool.set(name, audio);
    }
    audio.currentTime = 0;
    audio.volume = Math.max(0, Math.min(1, volume ?? DEFAULT_VOLUME[name] ?? 0.45));
    const p = audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    // ignore autoplay or media decode errors
  }
}

/** @param {boolean} next */
export function setMuted(next) {
  muted = Boolean(next);
  writeMutedPref(muted);
  if (muted) stopRoomTone();
  else startRoomToneIfAllowed();
}

/** @returns {boolean} */
export function isMuted() {
  return muted;
}

/** Pause ambient audio when the app enters the background. */
export function pauseForBackground() {
  pausedByBackground = true;
  stopRoomTone();
}

/** Resume ambient audio when returning to foreground (never unmutes a muted user). */
export function resumeFromBackground() {
  pausedByBackground = false;
  startRoomToneIfAllowed();
}

/** Convenience factory wrapping the singleton player. */
export function createSound() {
  bindUnlockListeners();

// On native launch, hydrate muted preference from @capacitor/preferences so it stays authoritative
import('../data/storage.js')
  .then(async ({ isNative, getStorage }) => {
    if (!isNative()) return;
    const saved = await getStorage().settings?.get?.(STORAGE_KEY);
    if (saved === '1' || saved === '0') {
      muted = saved === '1';
      if (muted) stopRoomTone();
    }
  })
  .catch(() => {});
  return {
    play,
    setMuted,
    isMuted,
    pauseForBackground,
    resumeFromBackground,
    ensureAmbient: startRoomToneIfAllowed,
  };
}
