"""Generate quiet, self-authored CC0 foley for Memory Jar (no external samples)."""
import os
import wave
import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'sound')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def smooth_noise(n, cutoff=1.0):
    white = rng.standard_normal(n)
    # Simple one-pole low-pass
    a = 1 - np.exp(-cutoff)
    out = np.zeros(n)
    for i in range(1, n):
        out[i] = a * white[i] + (1 - a) * out[i - 1]
    return out


def envelope(n, attack=0.08, release=0.3):
    t = np.linspace(0, 1, n)
    a = np.clip(t / attack, 0, 1)
    r = np.clip((1 - t) / release, 0, 1)
    return (a ** 1.5) * (r ** 1.8)


def save(name, sig, gain=0.28):
    sig = np.tanh(sig * gain * 3.0) * 0.7
    pcm = (np.clip(sig, -1, 1) * 32767).astype('<i2')
    path = os.path.join(OUT, name)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(name, os.path.getsize(path), 'bytes')


# Paper fold: two soft crinkles with a quiet filtered hiss
n = int(SR * 0.72)
t = np.arange(n) / SR
crinkle = smooth_noise(n, 0.42) * (np.exp(-((t - 0.18) / 0.11) ** 2) + 0.7 * np.exp(-((t - 0.44) / 0.14) ** 2))
grain = smooth_noise(n, 0.08) * envelope(n, 0.05, 0.4) * 0.35
save('paper_fold.wav', crinkle + grain, 0.38)

# Paper settle: a very short whisper as a packet lands
n = int(SR * 0.42)
t = np.arange(n) / SR
save('paper_settle.wav', smooth_noise(n, 0.34) * np.exp(-((t - 0.09) / 0.09) ** 2), 0.30)

# Lid open: gentle brass thread scrape followed by a small glass lip ring
n = int(SR * 0.85)
t = np.arange(n) / SR
scrape = smooth_noise(n, 0.14) * envelope(n, 0.12, 0.45) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t))
ring = (np.sin(2 * np.pi * 880 * t) * 0.35 + np.sin(2 * np.pi * 1320 * t) * 0.18) * np.exp(-np.maximum(t - 0.55, 0) * 18) * (t > 0.55)
save('lid_open.wav', scrape * 0.8 + ring, 0.22)

# Lid close: thread turn then a soft muted brass-on-glass tap
n = int(SR * 0.80)
t = np.arange(n) / SR
scrape = smooth_noise(n, 0.12) * envelope(n, 0.10, 0.42) * (0.6 + 0.4 * np.sin(2 * np.pi * 8 * t))
tap = (np.sin(2 * np.pi * 420 * t) * 0.4 + np.sin(2 * np.pi * 690 * t) * 0.2) * np.exp(-np.maximum(t - 0.58, 0) * 26) * (t > 0.58)
save('lid_close.wav', scrape * 0.75 + tap, 0.24)

# Glass clink: damped resonant modes, very quiet
n = int(SR * 0.55)
t = np.arange(n) / SR
clink = sum(amp * np.sin(2 * np.pi * f * t) * np.exp(-t * d)
            for f, amp, d in [(1180, 0.5, 11), (1790, 0.28, 15), (2630, 0.14, 20)])
save('glass_clink.wav', clink * np.clip(t / 0.004, 0, 1), 0.18)

# Quiet golden-hour room tone (6s seamless crossfaded pink-ish air + faint breeze)
n = int(SR * 6.0)
raw = smooth_noise(n, 0.03) * 0.6 + smooth_noise(n, 0.008) * 0.9
# Subtle slow air swell
t = np.arange(n) / SR
swell = 0.78 + 0.22 * np.sin(2 * np.pi * t / 6.0)
sig = raw * swell
# Crossfade ends for seamless looping
xf = int(SR * 0.8)
fade_in = np.linspace(0, 1, xf)
fade_out = np.linspace(1, 0, xf)
loop = sig[:-xf].copy()
loop[:xf] = sig[:xf] * fade_in + sig[-xf:] * fade_out
save('room_tone.wav', loop, 0.07)
