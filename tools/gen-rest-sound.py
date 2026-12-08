"""Generates the "rest finished" sound played by modules/rest-sound.

Two short, dry bubble-like pops, the second an octave and a sixth higher.
Run: python tools/gen-rest-sound.py  (needs numpy). After changing the sound,
rebuild the APK: the file is an Android raw resource of that module.
"""
import wave
from pathlib import Path

import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "modules" / "rest-sound" / "android" / "src" / "main" / "res" / "raw" / "rest_done.wav"


def pop(f, sec=0.18, decay=0.045, glide=1.15):
    # Pitch rises a little at the start (bubble), then a round tone that dies fast.
    x = np.arange(int(SR * sec)) / SR
    fr = f * (1 + (glide - 1) * (1 - np.exp(-x / 0.012))) / glide
    ph = 2 * np.pi * np.cumsum(fr) / SR
    s = np.sin(ph) + 0.12 * np.sin(2 * ph)
    return s * np.clip(x / 0.003, 0, 1) * np.exp(-x / decay)


def main():
    c5 = 523.25
    notes = [c5 * 2 ** (-3 / 12), c5 * 2 ** (9 / 12)]  # A4, then A5
    buf = np.zeros(int(SR * 0.32))
    for k, f in enumerate(notes):
        p = pop(f)
        i = int(SR * 0.07 * k)
        j = min(len(buf), i + len(p))
        buf[i:j] += p[: j - i]
    buf = buf / np.max(np.abs(buf)) * 0.95
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((buf * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    main()
