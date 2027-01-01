"""
Makes all sounds of the game: assets/sounds/*.wav.

Real recordings are the base where there are some: a gorilla, men who shout, and blows. Everything else is made here from noise and
sines: the ground that shakes, the chest, the drums and the jungle. The speaker of a phone cannot play what is lower than about
200 Hz, so each low sound is driven until it has enough tones above that.

Needs $WYLNN_ART/sfx (see README.md) and ffmpeg.
"""
import os
import subprocess
import sys
import wave

import numpy as np
from scipy import signal

RATE = 44100
SRC = os.path.join(os.environ['WYLNN_ART'], 'sfx')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'sounds')
GORILLA = 'gorilla/flac/gorilla_%s.flac'
HIT = 'un/independent_nu_ljudbank-hits_and_punches/hits/hit%02d.mp3.flac'
PUNCH = 'un/qubodupPunch/qubodupPunch/qubodupPunch%02d.flac'
TOWEL = 'un/wet_towel_on_floor/wet_towel_on_floor/wet_towel_on_floor-%02d.flac'
YELL = 'yelling/yelling sounds/%s.wav'
CREATURE = 'un/80-CC0-creature-SFX_0/%s.ogg'
rng = np.random.default_rng(100)


def read(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SRC, name), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    sound = np.frombuffer(raw, np.float32).astype(float)
    return sound / np.abs(sound).max()


def seconds(t):
    return int(round(t * RATE))


def times(t):
    return np.arange(seconds(t)) / RATE


def trim(sound, level=0.06, before=0.004):
    """Without the silence before it: a blow must be heard when it is seen."""
    loud = np.abs(sound) > level * np.abs(sound).max()
    return sound[max(0, np.argmax(loud) - seconds(before)):len(sound) - np.argmax(loud[::-1])]


def faster(sound, much):
    """Plays it so much faster, and so much higher."""
    return np.interp(np.arange(0, len(sound) - 1, much), np.arange(len(sound)), sound)


def fade(sound, rise=0.002, fall=0.03):
    sound = sound.copy()
    a, b = min(seconds(rise), len(sound)), min(seconds(fall), len(sound))
    if a:
        sound[:a] *= np.linspace(0, 1, a)
    if b:
        sound[-b:] *= np.linspace(1, 0, b) ** 1.5
    return sound


def band(sound, low=None, high=None, order=2):
    if low:
        sound = signal.sosfilt(signal.butter(order, low, 'high', fs=RATE, output='sos'), sound)
    if high:
        sound = signal.sosfilt(signal.butter(order, high, 'low', fs=RATE, output='sos'), sound)
    return sound


def drive(sound, much):
    """Pushes it into soft limits: louder and with more tones above."""
    return np.tanh(sound * much) / np.tanh(much)


def mix(*parts):
    """Each part is a sound, or a sound with its volume and the second when it starts."""
    parts = [part if isinstance(part, tuple) else (part, 1, 0) for part in parts]
    parts = [(*part, 0) if len(part) == 2 else part for part in parts]
    total = np.zeros(max(seconds(at) + len(sound) for sound, _, at in parts))
    for sound, volume, at in parts:
        total[seconds(at):seconds(at) + len(sound)] += sound * volume
    return total


def noise(t):
    return rng.standard_normal(seconds(t))


def outside(sound, wet=0.25, long=0.9, dark=2600):
    """The answer of the trees round the clearing: soft, dark, and a little later."""
    answer = noise(long) * np.exp(-times(long) * 5.2 / long)
    answer = band(answer, 180, dark)
    answer[:seconds(0.03)] = 0
    for at in rng.uniform(0.03, 0.16, 9):
        answer[seconds(at)] += rng.uniform(-9, 9)
    answer /= np.sqrt((answer ** 2).sum())
    tail = signal.fftconvolve(sound, answer)
    dry = np.concatenate([sound, np.zeros(len(tail) - len(sound))])
    return dry + wet * tail


def boom(high, low, t, fall=6.0, bend=14.0):
    """A low stroke whose tone falls."""
    x = times(t)
    tone = low + (high - low) * np.exp(-x * bend)
    return np.sin(2 * np.pi * np.cumsum(tone) / RATE) * np.exp(-x * fall)


def rubble(t, thick=90, fall=3.0):
    """Clods and small stones that come down."""
    total = np.zeros(seconds(t))
    for _ in range(int(thick * t)):
        at = min(rng.exponential(t / fall), t * 0.9)
        size = rng.uniform(0.15, 1) ** 2
        long = 0.012 + 0.05 * size
        grain = band(noise(long), 260, rng.uniform(900, 3600)) * np.exp(-times(long) * 5 / long)
        i = seconds(at)
        grain = grain[:len(total) - i]
        total[i:i + len(grain)] += grain * (0.3 + size)
    return total


def whoosh(t, low, high, peak=0.55):
    """Air that something large moves through."""
    x = np.linspace(0, 1, seconds(t))
    shape = np.where(x < peak, (x / peak) ** 2.2, ((1 - x) / (1 - peak)) ** 1.6)
    air = noise(t)
    slow, fast = band(air, low * 0.6, low * 1.7), band(air, high * 0.6, high * 1.5)
    return (slow * (1 - shape) + fast * shape * 0.8) * shape


def save(name, sound, peak=0.89, rate=32000):
    if rate != RATE:
        sound = signal.resample_poly(sound, rate // 100, RATE // 100)
    sound = sound / np.abs(sound).max() * peak
    path = os.path.join(OUT, name + '.wav')
    with wave.open(path, 'wb') as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes((sound * 32767).astype('<i2').tobytes())
    print(f'{name:10s} {len(sound) / rate:5.2f} s {os.path.getsize(path) // 1024:5d} KB')


# ---- The gorilla

def growl(t, tone, rough=27):
    """The rattle deep in his chest."""
    x = times(t)
    beat = 0.5 + 0.5 * signal.sawtooth(2 * np.pi * np.cumsum(rough * (1 + 0.12 * np.sin(2 * np.pi * 2.3 * x))) / RATE)
    voice = signal.sawtooth(2 * np.pi * np.cumsum(tone * (1 + 0.05 * np.sin(2 * np.pi * 3.1 * x))) / RATE) * 0.6 + noise(t) * 0.5
    return band(voice * beat, 90, 900)


def gorilla():
    roar = trim(read(GORILLA % 'roar'))
    snarls = [trim(read(GORILLA % f'snarl_{n:02d}')) for n in (1, 2, 3, 4)]
    t = 2.5
    x = times(t)
    shape = np.clip(x / 0.12, 0, 1) * np.clip((t - x) / 1.1, 0, 1) ** 1.3
    deep = growl(t, 82) * shape
    full = mix((faster(snarls[3], 0.62), 1.0), (faster(roar, 0.66), 0.95, 0.06), (faster(snarls[2], 0.7), 0.75, 0.5), (faster(roar, 0.58), 0.7, 0.62), (faster(snarls[1], 0.66), 0.5, 1.0), (deep, 0.34))
    save('roar', fade(outside(drive(band(full, 70), 2.6), 0.4, 1.5), 0.01, 0.5), 0.95)
    for i, (snarl, speed) in enumerate(((snarls[0], 0.74), (snarls[3], 0.8), (snarls[1], 0.72))):
        part = fade(snarl, 0.005, 0.15)
        save(f'snarl{i + 1}', fade(outside(drive(mix((faster(part, speed), 1), (growl(0.7, 74) * np.exp(-times(0.7) * 4), 0.3)), 2), 0.22, 0.7), 0.004, 0.2), 0.85)
    for i, (name, speed) in enumerate((('grunt_01', 0.84), ('grunt_03', 0.8), ('roar_01', 0.9))):
        save(f'effort{i + 1}', fade(drive(band(faster(trim(read(CREATURE % name)), speed), 80, 2600), 2.2), 0.004, 0.06), 0.7)
    # The flat hands on his chest: hollow, quick, and never quite even.
    beats = []
    at = 0.0
    for i in range(13):
        tone = 172 if i % 2 else 196
        x = times(0.2)
        pok = np.sin(2 * np.pi * tone * x) * np.exp(-x * 34) + 0.5 * np.sin(2 * np.pi * tone * 2.3 * x) * np.exp(-x * 60) + 0.3 * band(noise(0.2), 500, 2200) * np.exp(-x * 140)
        beats.append((pok, rng.uniform(0.72, 1) * (1 if i < 11 else 0.7), at))
        at += rng.uniform(0.088, 0.108)
    save('chest', fade(outside(drive(mix(*beats), 1.8), 0.3, 0.8), 0, 0.2), 0.9)
    for i in range(3):
        save(f'swing{i + 1}', fade(whoosh((0.34, 0.3, 0.4)[i], (190, 230, 160)[i], (900, 1100, 760)[i]), 0.01, 0.04), 0.62)


# ---- Blows

def blows():
    for i, (number, speed) in enumerate(((3, 0.86), (20, 0.9), (29, 0.84), (37, 0.92))):
        blow = trim(read(HIT % number))[:seconds(0.42)]
        smack = trim(read(PUNCH % (1 + i % 2 * 4)))
        low = boom(210, 74, 0.24, 15, 26)
        save(f'hit{i + 1}', fade(drive(mix((faster(blow, speed), 0.9), (smack, 0.55), (low, 0.75), (band(noise(0.05), 900, 4800) * np.exp(-times(0.05) * 90), 0.16)), 2.4), 0.0005, 0.08), 0.92)
    for i, number in enumerate((2, 3, 4)):
        save(f'punch{i + 1}', fade(drive(band(faster(trim(read(PUNCH % number)), 1.15), 110, 2400), 2.2), 0.0005, 0.05)[:seconds(0.26)], 0.6)
    for i, (number, speed) in enumerate(((3, 0.8), (8, 0.74), (10, 0.82))):
        body = trim(read(TOWEL % number))
        save(f'thud{i + 1}', fade(drive(mix((band(faster(body, speed), 90, 2100), 0.8), (boom(150, 62, 0.22, 17, 30), 0.8)), 1.9), 0.0005, 0.05), 0.72)
    ground = mix((boom(150, 38, 1.1, 4.6, 9), 1.0), (boom(300, 84, 0.5, 9, 20), 0.6), (band(noise(0.16), 120, 2600) * np.exp(-times(0.16) * 30), 0.55), (rubble(1.5, 110), 0.26, 0.05), (faster(trim(read(HIT % 19)), 0.7), 0.8))
    save('slam', fade(outside(drive(ground, 3.0), 0.3, 1.1, 1700), 0.0005, 0.3), 0.97)
    free = mix((boom(190, 46, 0.9, 5.4, 11), 1.0), (whoosh(0.5, 200, 1400, 0.2), 0.5), (band(noise(0.2), 160, 3600) * np.exp(-times(0.2) * 24), 0.5), (rubble(1.2, 90), 0.24, 0.1), (faster(trim(read(HIT % 36)), 0.74), 0.7))
    save('burst', fade(outside(drive(free, 2.8), 0.3, 1.0, 2000), 0.0005, 0.3), 0.96)
    save('tug', fade(drive(mix((boom(170, 88, 0.14, 24, 30), 1), (band(faster(trim(read(TOWEL % 5)), 1.1), 150, 1800), 0.5)), 2), 0.0005, 0.03), 0.6)
    save('grab', fade(drive(mix((band(faster(trim(read(TOWEL % 9)), 1.15), 200, 3000), 0.8), (boom(190, 96, 0.14, 22, 24), 0.7), (whoosh(0.16, 300, 1200), 0.3)), 1.8), 0.0005, 0.04), 0.7)


# ---- The men

def voice(name, speed=1.0, long=1.3):
    part = trim(band(read(YELL % name), 150), 0.1, 0.01)[:seconds(long)]
    return fade(faster(part, speed), 0.008, 0.12)


def many(names, count, t, low=0.9, high=1.12):
    """Many of them at once, each from his own place."""
    parts = []
    for i in range(count):
        one = voice(names[i % len(names)], rng.uniform(low, high))
        far = rng.uniform(0, 1)
        parts.append((band(one, None, 5200 - 3200 * far), 1 - 0.55 * far, rng.uniform(0, max(0.05, t - len(one) / RATE))))
    return mix(*parts)


SCREAMS = (('1yell4', 1.04), ('3yell2', 1.08), ('3yell15', 1.0), ('yell4', 1.06), ('3yell12', 1.1), ('yell10', 1.0))
OOFS = (('3grunt1', 1.0), ('3grunt4', 1.0), ('3grunt5', 0.94), ('1yell9', 1.06), ('3grunt2', 1.04))
CRIES = ('3yell1', '3yell14', '2yell11', '2yell8', '3yell10', '2yell4', 'yell5', 'yell2', '3yell11', '1yell12', '2yell3', 'yell8')


def men():
    for i, (name, speed) in enumerate(SCREAMS):
        save(f'scream{i + 1}', fade(outside(voice(name, speed, 1.1), 0.34, 0.8), 0.004, 0.2), 0.8)
    for i, (name, speed) in enumerate(OOFS):
        save(f'oof{i + 1}', fade(outside(voice(name, speed, 0.5), 0.2, 0.5), 0.003, 0.15), 0.72)
    save('heap', fade(outside(drive(many(CRIES, 20, 2.3), 1.6), 0.34, 1.0), 0.02, 0.5), 0.86)
    crowd = band(read('dl/crowd_shouting.ogg'), 160)
    cheer = crowd[seconds(18.6):seconds(23.4)]
    save('cheer', fade(outside(drive(mix((fade(cheer, 0.25, 1.4), 1.0), (many(CRIES, 16, 3.4), 0.42)), 1.5), 0.3, 1.0), 0.05, 0.8), 0.86)
    # A piece of it that goes round: its end goes over into its beginning.
    long, over = seconds(7.5), seconds(1.2)
    piece = crowd[seconds(6):seconds(6) + long + over].copy()
    loud = np.sqrt(signal.fftconvolve(piece ** 2, np.ones(seconds(0.5)) / seconds(0.5), 'same') + 1e-4)
    piece /= loud ** 0.7
    up = np.sqrt(np.linspace(0, 1, over))
    piece[:over] = piece[:over] * up + piece[long:] * up[::-1]
    save('crowd', band(np.tile(piece[:long], 2), 150, 3800)[long:], 0.8, 22050)


# ---- Drums and the jungle

def drum(tone, t=0.5, fall=9.0, slap=0.25):
    x = times(t)
    skin = boom(tone * 1.7, tone, t, fall, 30)
    return drive(skin + 0.4 * boom(tone * 3.1, tone * 2.2, t, fall * 2.2, 30) + slap * band(noise(t), 350, 2600) * np.exp(-x * 70), 2.2)


def add_round(total, sound, at, volume):
    """Adds it to a piece that goes round: what is longer than the piece comes in again at its beginning."""
    index = (seconds(at) + np.arange(len(sound))) % len(total)
    np.add.at(total, index, sound * volume)


def music():
    # Four bars, 126 beats a minute.
    beat = 60 / 126
    total = np.zeros(seconds(beat * 16))
    low, middle, high = drum(74, 0.7, 7), drum(118, 0.45, 11, 0.3), drum(168, 0.3, 16, 0.4)
    wood = band(noise(0.05), 1400, 4200) * np.exp(-times(0.05) * 130)
    for bar in range(4):
        b = bar * 4
        for at, volume in ((0, 1), (1.5, 0.7), (2, 0.9), (3.25, 0.5)) if bar < 3 else ((0, 1), (1.5, 0.7), (2, 0.9), (2.5, 0.8), (3, 0.95), (3.5, 1)):
            add_round(total, low, (b + at) * beat, volume)
        for at, volume in ((0.75, 0.4), (1, 0.62), (1.25, 0.3), (2.75, 0.5), (3, 0.66), (3.5, 0.45), (3.75, 0.4)):
            add_round(total, middle, (b + at) * beat, volume * rng.uniform(0.85, 1))
        for at, volume in ((0.5, 0.3), (1.75, 0.26), (2.25, 0.34), (2.5, 0.22)) if bar % 2 == 0 else ((0.5, 0.3), (1.5, 0.2), (1.75, 0.36), (3.25, 0.4), (3.625, 0.3)):
            add_round(total, high, (b + at) * beat, volume)
        for at in np.arange(0, 4, 0.5):
            add_round(total, wood, (b + at) * beat, 0.09 if at % 1 else 0.15)
    wet = signal.fftconvolve(np.tile(total, 2), band(noise(0.7) * np.exp(-times(0.7) * 7), 160, 2200) / 60)[len(total):2 * len(total)]
    save('drums', drive(total + wet * 0.5, 1.3), 0.86, 22050)
    save('fight', fade(outside(drive(mix((low, 1), (drum(96, 0.9, 5), 0.9), (band(noise(0.3), 300, 3000) * np.exp(-times(0.3) * 16), 0.14)), 2), 0.4, 1.3), 0, 0.3), 0.92)
    save('ready', fade(outside(mix((growl(0.9, 92, 24) * np.sin(np.linspace(0, np.pi, seconds(0.9))) ** 1.5, 0.7), (drum(104, 0.5, 9), 0.8, 0.5), (drum(138, 0.5, 9), 0.8, 0.64)), 0.25, 0.7), 0.02, 0.2), 0.75)
    save('end', fade(outside(mix((low, 0.9), (low, 0.8, beat * 0.5), (middle, 0.7, beat * 0.75), (drum(66, 1.1, 4.4), 1.1, beat)), 0.4, 1.3), 0, 0.4), 0.9)
    save('ui', fade(mix((drum(210, 0.12, 34, 0.5), 1), (wood, 0.5)), 0, 0.02), 0.5)


def chirp(tones, each, curve=0.0, rough=0.0):
    """A bird: short whistles, each from one tone to the next."""
    parts = []
    at = 0.0
    for low, high in tones:
        x = times(each)
        part = x / each
        tone = low + (high - low) * part ** (1 + curve)
        tone = tone * (1 + rough * np.sin(2 * np.pi * 38 * x))
        whistle = np.sin(2 * np.pi * np.cumsum(tone) / RATE)
        parts.append((whistle * np.sin(np.pi * part) ** 0.8, rng.uniform(0.7, 1), at))
        at += each * rng.uniform(1.1, 1.6)
    return mix(*parts)


def jungle():
    t = 13.0
    size = seconds(t)
    total = np.zeros(size)
    hum = np.tile(noise(t), 2)
    x = np.arange(size) / RATE
    wind = band(hum, 160, 700)[size:] * (0.6 + 0.4 * np.sin(2 * np.pi * x / t) * np.sin(2 * np.pi * 2 * x / t + 1))
    total += wind * 0.10
    for tone, rate, start, long, volume in ((4300, 46, 1.0, 5.2, 0.05), (5200, 61, 5.6, 4.4, 0.04), (3700, 39, 9.2, 4.6, 0.045)):
        hiss = band(noise(long), tone * 0.9, tone * 1.1, 3) * (0.5 + 0.5 * np.sin(2 * np.pi * rate * times(long))) ** 2 * np.sin(np.linspace(0, np.pi, seconds(long))) ** 1.2
        add_round(total, hiss, start, volume * 4)
    birds = [
        (chirp([(1500, 2100), (2100, 1700), (1700, 2500)], 0.13), (0.4, 7.1)),
        (chirp([(2900, 2400)] * 6, 0.06, 0, 0.02), (2.2, 10.4)),
        (chirp([(900, 1250), (1250, 820)], 0.26, 0.6, 0.015), (3.6, 11.8)),
        (chirp([(3400, 4100), (4100, 3300)] * 3, 0.045), (5.2, 8.8)),
        (chirp([(620, 760), (760, 560), (620, 540)], 0.2, 0.2, 0.05), (6.3, 12.5)),
    ]
    for bird, starts in birds:
        for start in starts:
            far = rng.uniform(0.35, 1)
            add_round(total, outside(band(bird, None, 2200 + 4200 * far), 0.9, 1.1, 3400), start, 0.11 * far)
    save('jungle', total, 0.6, 22050)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    wanted = sys.argv[1:]
    for make in (gorilla, blows, men, music, jungle):
        if not wanted or make.__name__ in wanted:
            make()
