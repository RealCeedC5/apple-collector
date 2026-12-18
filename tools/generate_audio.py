#!/usr/bin/env python3
"""
Apple Collector - chiptune sound effect + music generator.

Synthesises every sound in assets/audio from simple oscillators, so the
audio is original, license-free and reproducible:

    pip install numpy
    python3 tools/generate_audio.py      (needs ffmpeg for music.mp3)
"""
import os
import subprocess
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "assets", "audio"))
SR = 22050
rng = np.random.default_rng(42)


def t_axis(dur, sr=SR):
    return np.arange(int(dur * sr)) / sr


def phase(freq, dur, sr=SR):
    f = np.broadcast_to(np.asarray(freq, dtype=np.float64), (int(dur * sr),))
    return np.cumsum(f) / sr


def square(freq, dur, duty=0.5, sr=SR):
    p = phase(freq, dur, sr) % 1.0
    return np.where(p < duty, 1.0, -1.0)


def tri(freq, dur, sr=SR):
    p = phase(freq, dur, sr) % 1.0
    return 4 * np.abs(p - 0.5) - 1


def sine(freq, dur, sr=SR):
    return np.sin(2 * np.pi * phase(freq, dur, sr))


def noise(dur, sr=SR):
    return rng.uniform(-1, 1, int(dur * sr))


def lowpass(x, a):
    y = np.zeros_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc += a * (v - acc)
        y[i] = acc
    return y


def env_exp(dur, k, sr=SR):
    return np.exp(-t_axis(dur, sr) * k)


def env_adsr(dur, a=0.005, d=0.05, s=0.6, r=0.05, sr=SR):
    n = int(dur * sr)
    e = np.full(n, s)
    na, nd, nr = int(a * sr), int(d * sr), int(r * sr)
    if na:
        e[:na] = np.linspace(0, 1, na)
    if nd:
        e[na:na + nd] = np.linspace(1, s, len(e[na:na + nd]))
    if nr:
        e[-nr:] *= np.linspace(1, 0, nr)
    return e


def sweep(f0, f1, dur, sr=SR, curve=1.0):
    t = np.linspace(0, 1, int(dur * sr)) ** curve
    return f0 + (f1 - f0) * t


def mix(*parts):
    n = max(len(p) for p in parts)
    out = np.zeros(n)
    for p in parts:
        out[: len(p)] += p
    return out


def seq(*parts):
    return np.concatenate(parts)


def fade(x, ms_in=2, ms_out=8, sr=SR):
    x = x.copy()
    ni, no = int(ms_in * sr / 1000), int(ms_out * sr / 1000)
    if ni:
        x[:ni] *= np.linspace(0, 1, ni)
    if no:
        x[-no:] *= np.linspace(1, 0, no)
    return x


def norm(x, peak=0.8):
    m = np.max(np.abs(x)) or 1
    return x / m * peak


def write_wav(name, x, sr=SR):
    os.makedirs(OUT, exist_ok=True)
    data = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    path = os.path.join(OUT, name)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(data.tobytes())
    print("wrote", name, f"{len(x) / sr:.2f}s")


def note_freq(n):
    names = {"C": -9, "C#": -8, "Db": -8, "D": -7, "D#": -6, "Eb": -6, "E": -5, "F": -4,
             "F#": -3, "Gb": -3, "G": -2, "G#": -1, "Ab": -1, "A": 0, "A#": 1, "Bb": 1, "B": 2}
    name, octave = n[:-1], int(n[-1])
    semis = names[name] + (octave - 4) * 12
    return 440.0 * 2 ** (semis / 12)


# --------------------------------------------------------------------------
# Sound effects
# --------------------------------------------------------------------------
def sfx():
    # UI click
    d = 0.06
    x = square(sweep(700, 1150, d), d, 0.25) * env_exp(d, 55)
    write_wav("click.wav", norm(fade(x), 0.55))

    # soft hover tick
    d = 0.035
    x = tri(980, d) * env_exp(d, 90)
    write_wav("tick.wav", norm(fade(x), 0.4))

    # wooden knock (apple hits a wall)
    for k, (f0, f1) in enumerate(((210, 95), (260, 120))):
        d = 0.11
        body = sine(sweep(f0, f1, d, curve=0.5), d) * env_exp(d, 38)
        click = lowpass(noise(d), 0.35) * env_exp(d, 140) * 0.9
        overt = sine(f0 * 3.1, d) * env_exp(d, 90) * 0.25
        write_wav(f"knock{k + 1}.wav", norm(fade(mix(body, click, overt), 1, 10), 0.85))

    # apple vs apple "tok"
    d = 0.07
    x = mix(sine(sweep(820, 560, d), d) * env_exp(d, 60), lowpass(noise(d), 0.6) * env_exp(d, 200) * 0.5)
    write_wav("tok.wav", norm(fade(x, 1, 8), 0.7))

    # bumper boing
    d = 0.26
    f = sweep(240, 640, d, curve=0.6) * (1 + 0.06 * np.sin(2 * np.pi * 28 * t_axis(d)))
    x = mix(square(f, d, 0.5) * 0.5, tri(f * 0.5, d)) * env_exp(d, 11)
    write_wav("boing.wav", norm(fade(x), 0.7))

    # rubber wall bounce
    d = 0.14
    f = sweep(380, 520, d) * (1 + 0.05 * np.sin(2 * np.pi * 40 * t_axis(d)))
    x = tri(f, d) * env_exp(d, 20)
    write_wav("bounce.wav", norm(fade(x), 0.6))

    # collect chime
    parts = []
    for n, dur in (("E6", 0.055), ("G6", 0.055), ("C7", 0.22)):
        fr = note_freq(n)
        p = (square(fr, dur, 0.25) * 0.45 + tri(fr, dur)) * env_exp(dur, 9 if dur > 0.1 else 3)
        parts.append(fade(p, 1, 4))
    x = seq(*parts)
    sparkle = tri(note_freq("E7"), len(x) / SR) * env_exp(len(x) / SR, 14) * 0.25
    write_wav("collect.wav", norm(mix(x, sparkle), 0.7))

    # apple falls into a hole (slide whistle + plop)
    d = 0.55
    f = sweep(950, 140, d, curve=0.8) * (1 + 0.03 * np.sin(2 * np.pi * 16 * t_axis(d)))
    whistle = sine(f, d) * env_adsr(d, 0.01, 0.1, 0.8, 0.12)
    plop = sine(sweep(120, 60, 0.12), 0.12) * env_exp(0.12, 30)
    write_wav("fall.wav", norm(seq(fade(whistle), plop), 0.65))

    # spike pop
    d = 0.16
    burst = lowpass(noise(d), 0.8) * env_exp(d, 45)
    squish = square(sweep(320, 70, d, curve=0.5), d, 0.3) * env_exp(d, 18) * 0.6
    write_wav("pop.wav", norm(fade(mix(burst, squish), 1, 10), 0.8))

    # black hole swallow
    d = 0.8
    f = sweep(640, 55, d, curve=0.7) * (1 + 0.12 * np.sin(2 * np.pi * sweep(14, 4, d) * t_axis(d)))
    x = (sine(f, d) * 0.7 + square(f * 0.5, d, 0.5) * 0.15) * env_adsr(d, 0.02, 0.2, 0.7, 0.3)
    echo = np.zeros(int(len(x) * 1.35))
    echo[: len(x)] += x
    dl = int(0.11 * SR)
    echo[dl: dl + len(x)] += x * 0.35
    write_wav("swallow.wav", norm(fade(echo), 0.65))

    # level start whoosh
    d = 0.22
    x = mix(square(sweep(260, 900, d, curve=0.7), d, 0.25) * env_adsr(d, 0.01, 0.05, 0.6, 0.08) * 0.4,
            tri(sweep(520, 1800, d), d) * env_exp(d, 8) * 0.5)
    write_wav("start.wav", norm(fade(x), 0.55))

    # star ding
    d = 0.35
    x = mix(tri(note_freq("C7"), d) * env_exp(d, 9), sine(note_freq("G7"), d) * env_exp(d, 14) * 0.4)
    write_wav("star.wav", norm(fade(x, 1, 20), 0.6))

    # victory jingle
    lead = []
    for n, dur in (("C5", 0.1), ("E5", 0.1), ("G5", 0.1), ("C6", 0.16), ("G5", 0.1), ("C6", 0.5)):
        fr = note_freq(n)
        lead.append(fade(square(fr, dur, 0.25) * env_adsr(dur, 0.005, 0.04, 0.7, 0.03), 1, 6))
    lead = seq(*lead)
    bass = seq(*[fade(tri(note_freq(n), dur) * env_adsr(dur, 0.005, 0.03, 0.8, 0.03))
                 for n, dur in (("C3", 0.3), ("G3", 0.26), ("C4", 0.6))])
    chord_d = 0.7
    chord = sum(tri(note_freq(n), chord_d) for n in ("E5", "G5", "C6")) / 3 * env_exp(chord_d, 3.5)
    x = mix(lead * 0.5, bass * 0.6, np.concatenate([np.zeros(int(0.66 * SR)), chord * 0.5]))
    write_wav("win.wav", norm(fade(x, 2, 60), 0.7))

    # game over
    parts = []
    for n, dur in (("G4", 0.16), ("F#4", 0.16), ("F4", 0.16), ("E4", 0.5)):
        fr = note_freq(n)
        vib = fr * (1 + (0.015 * np.sin(2 * np.pi * 7 * t_axis(dur)) if dur > 0.3 else 0))
        parts.append(fade(square(vib, dur, 0.5) * env_adsr(dur, 0.005, 0.05, 0.7, 0.06) * 0.5 + tri(vib * 0.5, dur) * 0.4, 1, 8))
    write_wav("lose.wav", norm(seq(*parts), 0.65))

    # unlock / menu confirm
    d = 0.18
    x = seq(fade(square(note_freq("A5"), 0.06, 0.25) * env_exp(0.06, 20)),
            fade(square(note_freq("E6"), 0.12, 0.25) * env_exp(0.12, 14)))
    write_wav("confirm.wav", norm(x, 0.5))

    # ---- loops (seamless, 1 s) ----
    d = 1.0
    t = t_axis(d)
    hum = (np.sin(2 * np.pi * 110 * t) * 0.6 + np.sin(2 * np.pi * 220 * t) * 0.25 + np.sin(2 * np.pi * 330 * t) * 0.12
           + np.sign(np.sin(2 * np.pi * 55 * t)) * 0.06)
    hum *= 0.75 + 0.25 * np.sin(2 * np.pi * 8 * t)
    write_wav("magnet.wav", norm(hum, 0.5))

    n = int(d * SR)
    raw = lowpass(lowpass(noise(d + 0.2), 0.06), 0.12)
    raw = raw[: n + int(0.2 * SR)]
    xf = int(0.2 * SR)
    loop = raw[:n].copy()
    tail = raw[n: n + xf]
    w = np.linspace(0, 1, xf)
    loop[:xf] = loop[:xf] * w + tail * (1 - w)
    loop *= 0.85 + 0.15 * np.sin(2 * np.pi * 12 * t)
    write_wav("roll.wav", norm(loop, 0.6))


# --------------------------------------------------------------------------
# Background music
# --------------------------------------------------------------------------
MSR = 44100
BPM = 96
BEAT = 60.0 / BPM

CHORDS = ["F", "C", "Dm", "Am", "Bb", "F", "Gm", "C", "F", "C", "Dm", "Am", "Bb", "C", "F", "F"]
CHORD_NOTES = {
    "F": ["F", "A", "C"], "C": ["C", "E", "G"], "Dm": ["D", "F", "A"], "Am": ["A", "C", "E"],
    "Bb": ["Bb", "D", "F"], "Gm": ["G", "Bb", "D"],
}
MELODY = [
    [("A4", 1), ("C5", 1), ("F5", 1.5), ("E5", 0.5)],
    [("D5", 1), ("C5", 1), ("G4", 2)],
    [("A4", 1), ("D5", 1), ("F5", 1), ("E5", 1)],
    [("C5", 2), ("A4", 1), (None, 1)],
    [("Bb4", 1), ("D5", 1), ("F5", 1), ("D5", 1)],
    [("C5", 1), ("A4", 1), ("F4", 2)],
    [("G4", 1), ("Bb4", 1), ("D5", 1), ("C5", 1)],
    [("E5", 2), ("C5", 1), (None, 1)],
    [("F5", 1), ("E5", 0.5), ("F5", 0.5), ("A5", 1), ("G5", 1)],
    [("E5", 1), ("D5", 1), ("C5", 2)],
    [("D5", 1), ("F5", 1), ("A5", 1), ("G5", 1)],
    [("E5", 2), ("C5", 1), (None, 1)],
    [("D5", 1), ("F5", 1), ("Bb5", 1), ("A5", 1)],
    [("G5", 1), ("E5", 1), ("C5", 1), ("E5", 1)],
    [("F5", 2), ("C5", 1), ("A4", 1)],
    [("F4", 2), (None, 2)],
]


def place(buf, start, x):
    i = int(start * MSR)
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i]


def music():
    bars = len(CHORDS)
    total = bars * 4 * BEAT
    n = int(total * MSR)
    lead = np.zeros(n)
    bass = np.zeros(n)
    arp = np.zeros(n)
    drums = np.zeros(n)

    for b, ch in enumerate(CHORDS):
        t0 = b * 4 * BEAT
        notes = CHORD_NOTES[ch]
        root = notes[0]
        fifth = notes[2]
        # bass: root - fifth - root - fifth (bouncy quarter notes)
        for k, nn in enumerate([root, fifth, root, fifth]):
            octv = "2" if nn in ("A", "Bb", "B") and k % 2 == 0 else "3"
            fr = note_freq(nn + octv)
            d = BEAT * 0.9
            x = tri(fr, d, MSR) * env_adsr(d, 0.004, 0.08, 0.65, 0.06, MSR)
            place(bass, t0 + k * BEAT, x)
        # soft arpeggio in eighths
        pattern = [notes[0], notes[1], notes[2], notes[1]] * 2
        for k, nn in enumerate(pattern):
            fr = note_freq(nn + "4")
            d = BEAT * 0.45
            x = square(fr, d, 0.125, MSR) * env_exp(d, 14, MSR)
            place(arp, t0 + k * BEAT / 2, fade(x, 1, 6, MSR))
        # drums: kick on 1 and 3, hat on offbeats
        for k in range(4):
            if k % 2 == 0:
                d = 0.14
                kick = np.sin(2 * np.pi * np.cumsum(sweep(130, 45, d, MSR)) / MSR) * env_exp(d, 26, MSR)
                place(drums, t0 + k * BEAT, kick * 0.9)
            d = 0.04
            hat = noise(d, MSR)
            hat = hat - lowpass(hat, 0.5)
            place(drums, t0 + k * BEAT + BEAT / 2, hat * env_exp(d, 90, MSR) * 0.35)
        # melody
        tt = t0
        for nn, beats in MELODY[b]:
            d = beats * BEAT
            if nn:
                fr = note_freq(nn)
                vib = fr * (1 + 0.006 * np.sin(2 * np.pi * 5.5 * t_axis(d * 0.98, MSR)))
                x = square(vib, d * 0.98, 0.25, MSR) * env_adsr(d * 0.98, 0.006, 0.08, 0.55, 0.05, MSR)
                x += tri(vib, d * 0.98, MSR) * 0.5 * env_adsr(d * 0.98, 0.006, 0.08, 0.55, 0.05, MSR)
                place(lead, tt, fade(x, 2, 10, MSR))
            tt += d

    # simple echo on the lead for a cosy room feel
    dl = int(BEAT * 0.75 * MSR)
    echo = np.zeros(n)
    echo[dl:] = lead[:-dl] * 0.25
    echo[:dl] += lead[-dl:] * 0.25  # wrap for seamless loop
    out = lead * 0.32 + echo * 0.32 + bass * 0.42 + arp * 0.12 + drums * 0.22
    out = norm(out, 0.75)
    wav_path = os.path.join(OUT, "_music_tmp.wav")
    data = (np.clip(out, -1, 1) * 32767).astype(np.int16)
    with wave.open(wav_path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(MSR)
        w.writeframes(data.tobytes())
    mp3 = os.path.join(OUT, "music.mp3")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-codec:a", "libmp3lame", "-b:a", "96k", mp3], check=True)
    os.remove(wav_path)
    print(f"wrote music.mp3 {total:.2f}s (loop length)")


if __name__ == "__main__":
    sfx()
    music()
