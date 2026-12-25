const STORAGE_KEY = 'memory-jar:muted';

const SOUND_FILES = Object.freeze({
  paper_fold: '/assets/sound/paper_fold.wav',
  paper_settle: '/assets/sound/paper_settle.wav',
  lid_open: '/assets/sound/lid_open.wav',
  lid_close: '/assets/sound/lid_close.wav',
  glass_clink: '/assets/sound/glass_clink.wav',
});

/** 3 calm public-domain Erik Satie Gnossiennes — randomly picks one to loop on load */
const AMBIENT_TRACKS = Object.freeze([
  '/assets/sound/calm_gnossienne_1.mp3',
  '/assets/sound/calm_gnossienne_2.mp3',
  '/assets/sound/calm_gnossienne_3.mp3',
]);

const DEFAULT_VOLUME = Object.freeze({
  paper_fold: 0.42,
  paper_settle: 0.35,
  lid_open: 0.48,
  lid_close: 0.5,
  glass_clink: 0.36,
  ambient: 0.24,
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
let unlockBound = false;

function startRoomToneIfAllowed() {
  if (muted || !unlocked || typeof Audio === 'undefined') return;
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

/** Convenience factory wrapping the singleton player. */
export function createSound() {
  bindUnlockListeners();
  return {
    play,
    setMuted,
    isMuted,
    ensureAmbient: startRoomToneIfAllowed,
  };
}
