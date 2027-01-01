"""
Puts the letters of the game, the signs on its buttons and the small picture of the gorilla on one picture, and writes down where
each of them is.

    python letters.py

Letters and signs are white on nothing, the game gives them their colors. The fonts are Anton for what is large and Barlow
Condensed for what is small, see README.md. The gorilla's face comes from the game itself, see tools/shot.mjs.
"""

import io
import math
import os

import numpy as np
import PIL.Image
import PIL.ImageChops
import PIL.ImageDraw
import PIL.ImageFont
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(os.path.dirname(HERE))
SOURCES = os.environ.get('WYLNN_ART', '')
WORK = os.environ.get('WYLNN_WORK', '/tmp')
FACES = {
    'heavy': ('fontsource-anton-6.0.3/package/files/anton-latin-400-normal.woff2', 120, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !,.:+-/\'×'),
    'plain': ('fontsource-barlow-condensed-6.0.3/package/files/barlow-condensed-latin-700-normal.woff2', 54, ''.join(chr(c) for c in range(32, 127)) + '×'),
}
WIDE = 1408
ROOM = 6
SIGN = 132


def font_of(path, cap):
    """A font whose capitals are `cap` pixels high."""
    file = TTFont(os.path.join(SOURCES, 'fonts', path))
    file.flavor = None
    data = io.BytesIO()
    file.save(data)
    high = file['OS/2'].sCapHeight or file['glyf']['H'].yMax
    size = cap * file['head'].unitsPerEm / high
    return PIL.ImageFont.truetype(io.BytesIO(data.getvalue()), size, layout_engine=PIL.ImageFont.Layout.RAQM)


# ---- The signs on the buttons, drawn 8 times as large. All are in a square from -1 to 1, y up.


class Sign:
    def __init__(self):
        self.big = SIGN * 8
        self.picture = PIL.Image.new('L', (self.big, self.big), 0)
        self.draw = PIL.ImageDraw.Draw(self.picture)

    def at(self, x, y):
        return ((x + 1) / 2 * self.big, (1 - y) / 2 * self.big)

    def shape(self, points, fill=255):
        self.draw.polygon([self.at(*p) for p in points], fill=fill)

    def ball(self, x, y, r, fill=255):
        (x0, y0), (x1, y1) = self.at(x - r, y + r), self.at(x + r, y - r)
        self.draw.ellipse((x0, y0, x1, y1), fill=fill)

    def line(self, points, thick, fill=255):
        """A line with round ends and corners."""
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            n = math.hypot(bx - ax, by - ay) or 1
            ox, oy = -(by - ay) / n * thick / 2, (bx - ax) / n * thick / 2
            self.shape([(ax + ox, ay + oy), (bx + ox, by + oy), (bx - ox, by - oy), (ax - ox, ay - oy)], fill)
        for x, y in points:
            self.ball(x, y, thick / 2, fill)

    def done(self):
        return self.picture.resize((SIGN, SIGN), PIL.Image.LANCZOS)


def swipe():
    """Three cuts of a claw."""
    s = Sign()
    for k, (shift, long) in enumerate([(-0.42, 0.82), (0.0, 1.0), (0.42, 0.86)]):
        outer, inner = [], []
        for t in np.linspace(0, 1, 24):
            # From the upper right down to the left, a bit bent.
            x = shift + 0.46 * long - 0.92 * long * t + 0.16 * math.sin(math.pi * t)
            y = 0.84 * long - 1.62 * long * t
            thick = 0.17 * math.sin(math.pi * min(1, t * 0.94 + 0.02)) ** 0.8
            outer.append((x + thick * 0.55, y - thick * 0.25))
            inner.append((x - thick * 0.55, y + thick * 0.25))
        s.shape(outer + inner[::-1])
    return s.done()


def slam():
    """A fist that hits the ground."""
    s = Sign()
    for i in range(4):
        x = -0.51 + i * 0.275
        s.line([(x, 0.60 - abs(i - 1.4) * 0.05), (x, 0.02)], 0.245)
    s.line([(-0.52, 0.02), (0.30, 0.02)], 0.25)
    # The thumb lies over the fingers, with a dark line round it.
    s.line([(0.55, 0.30), (0.50, 0.06), (0.02, -0.02)], 0.36, 0)
    s.line([(0.55, 0.30), (0.50, 0.06), (0.02, -0.02)], 0.245)
    for i in range(3):
        x = -0.372 + i * 0.275
        s.line([(x, 0.70), (x, 0.26)], 0.032, 0)
    for x, y, tx, ty in ((-0.50, -0.38, -0.80, -0.62), (-0.18, -0.44, -0.28, -0.80), (0.18, -0.44, 0.28, -0.80), (0.50, -0.38, 0.80, -0.62)):
        s.line([(x, y), (tx, ty)], 0.115)
    return s.done()


def grab():
    """An open hand."""
    s = Sign()
    for (ax, ay), (bx, by), thick in (((-0.34, -0.10), (-0.52, 0.44), 0.21), ((-0.10, 0.0), (-0.17, 0.72), 0.22), ((0.15, 0.0), (0.18, 0.70), 0.22), ((0.38, -0.08), (0.50, 0.46), 0.20)):
        s.line([(ax, ay), ((ax * 0.45 + bx * 0.55), ay * 0.45 + by * 0.55), (bx * 0.96, by)], thick)
    s.shape([(-0.46, -0.02), (0.49, -0.02), (0.42, -0.50), (0.24, -0.74), (-0.24, -0.74), (-0.42, -0.50)])
    s.line([(-0.32, -0.52), (-0.66, -0.20), (-0.80, 0.04)], 0.22)
    s.line([(-0.20, -0.62), (0.20, -0.62)], 0.24)
    return s.done()


def throw():
    """A man who flies."""
    s = Sign()
    s.ball(0.50, 0.44, 0.19)
    s.line([(0.28, 0.24), (-0.18, -0.10)], 0.25)
    s.line([(0.26, 0.30), (0.02, 0.62), (0.16, 0.84)], 0.135)
    s.line([(0.30, 0.16), (0.60, -0.08), (0.84, 0.02)], 0.135)
    s.line([(-0.16, -0.04), (-0.50, -0.02), (-0.72, 0.22)], 0.155)
    s.line([(-0.14, -0.14), (-0.28, -0.46), (-0.60, -0.54)], 0.155)
    for x, y, long in ((0.22, -0.40, 0.34), (0.02, -0.66, 0.34), (0.52, -0.34, 0.26)):
        s.line([(x, y), (x - long * 0.80, y - long * 0.60)], 0.07)
    return s.done()


def charge():
    """Straight on, and fast."""
    s = Sign()
    for y in (0.10, -0.40):
        s.line([(-0.56, y - 0.02), (0, y + 0.54), (0.56, y - 0.02)], 0.235)
    for x, high in ((-0.52, 0.30), (0, 0.42), (0.52, 0.30)):
        s.line([(x, -0.62), (x, -0.62 - high * 0.6)], 0.11)
    return s.done()


def roar():
    """A mouth full of teeth."""
    s = Sign()
    outline = [(0.86 * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)), 0.78 * math.copysign(abs(math.sin(a)) ** 0.9, math.sin(a)) * (1 if math.sin(a) > 0 else 1.0)) for a in np.linspace(0, 2 * math.pi, 90)]
    s.shape(outline)
    s.shape([(x * 0.80, y * 0.78) for x, y in outline], 0)
    for x, wide, long in ((-0.44, 0.15, 0.50), (0.44, 0.15, 0.50), (-0.20, 0.11, 0.22), (0, 0.11, 0.22), (0.20, 0.11, 0.22)):
        top = 0.64
        s.shape([(x - wide, top), (x + wide, top), (x + wide * 0.5, top - 0.06 - long * 0.6), (x, top - 0.06 - long), (x - wide * 0.5, top - 0.06 - long * 0.6)])
    for x, wide, long in ((-0.34, 0.13, 0.36), (0.34, 0.13, 0.36), (-0.11, 0.10, 0.16), (0.11, 0.10, 0.16)):
        low = -0.64
        s.shape([(x - wide, low), (x + wide, low), (x + wide * 0.5, low + 0.06 + long * 0.6), (x, low + 0.06 + long), (x - wide * 0.5, low + 0.06 + long * 0.6)])
    return s.done()


SIGNS = {'swipe': swipe, 'slam': slam, 'grab': grab, 'throw': throw, 'charge': charge, 'roar': roar}


def portrait(size):
    """His face. A bit brighter than in the game, because it is so small."""
    face = np.asarray(PIL.Image.open(os.path.join(WORK, 'portrait_raw.png')).convert('RGB').crop((176, 8, 508, 340)).resize((size, size), PIL.Image.LANCZOS)) / 255.0
    face = np.clip(face * 1.5, 0, 1) ** 0.86
    grey = face.mean(axis=2, keepdims=True)
    face = np.clip(grey + (face - grey) * 1.25, 0, 1)
    return PIL.Image.fromarray((face * 255).astype(np.uint8))


def main():
    cells, faces = [], {}
    for face, (path, cap, letters) in FACES.items():
        font = font_of(path, cap)
        top = min(font.getbbox(c, anchor='ls')[1] for c in letters)
        low = max(font.getbbox(c, anchor='ls')[3] for c in letters)
        over = math.ceil(-top) - cap + ROOM
        line = over + cap + math.ceil(low) + ROOM
        found = {}
        for c in letters:
            step = font.getlength(c)
            x0, _, x1, _ = font.getbbox(c, anchor='ls')
            if x1 <= x0 or c == ' ':
                found[c] = [0, 0, 0, 0, round(step, 1)]
                continue
            before = ROOM - math.floor(x0)
            found[c] = [0, 0, before + math.ceil(x1) + ROOM, before, round(step, 1)]
            cells.append((face, c, font, over + cap, line))
        pairs = {}
        for a in letters:
            for b in letters:
                less = font.getlength(a + b) - font.getlength(a) - font.getlength(b)
                if abs(less) >= cap * 0.022:
                    pairs[a + b] = round(less, 1)
        faces[face] = {'cap': cap, 'over': over, 'line': line, 'letters': found, 'pairs': pairs}
    x = y = 0
    places, last = {}, None
    for face, c, font, foot, line in cells:
        cell = faces[face]['letters'][c]
        if last != face and last is not None:
            x, y = 0, y + faces[last]['line']
        last = face
        if x + cell[2] > WIDE:
            x, y = 0, y + line
        cell[0], cell[1] = x, y
        x += cell[2]
    y += faces[last]['line']
    face_size = 190
    marks = {}
    for i, name in enumerate(SIGNS):
        marks[name] = [i * (SIGN + 4), y + 2, SIGN, SIGN]
    marks['face'] = [len(SIGNS) * (SIGN + 4) + 4, y + 2, face_size, face_size]
    high = y + 2 + face_size + 4
    high += -high % 4
    alpha = PIL.Image.new('L', (WIDE, high), 0)
    color = PIL.Image.new('RGB', (WIDE, high), (255, 255, 255))
    pen = PIL.ImageDraw.Draw(alpha)
    for face, c, font, foot, line in cells:
        left, top, _, before, _ = faces[face]['letters'][c]
        pen.text((left + before, top + foot), c, fill=255, font=font, anchor='ls')
    for name, make in SIGNS.items():
        alpha.paste(make(), tuple(marks[name][:2]))
    color.paste(portrait(face_size), tuple(marks['face'][:2]))
    alpha.paste(255, (marks['face'][0], marks['face'][1], marks['face'][0] + face_size, marks['face'][1] + face_size))
    os.makedirs(os.path.join(GAME, 'assets/ui'), exist_ok=True)
    color.putalpha(alpha)
    color.save(os.path.join(GAME, 'assets/ui/letters.png'), optimize=True)

    def key(c):
        return c if c.isalnum() and c.isascii() and not (len(c) > 1 and c[0].isdigit()) else "'" + c.replace('\\', '\\\\').replace("'", "\\'") + "'"

    def rows(entries):
        out, line = [], ''
        for name, value in entries:
            entry = f'{key(name)}: {value}, '.replace('.0,', ',').replace('.0]', ']')
            if len(line) + len(entry) > 150:
                out.append(line.rstrip())
                line = ''
            line += entry
        return '\n'.join('      ' + row for row in [*out, line.rstrip()] if row)

    text = f'''/** Where the letters are on `assets/ui/letters.png`. Written by `tools/art/letters.py`, do not change it by hand. */

/** `plain` is for what is small, `heavy` for what is large. It has capitals and digits only. */
export type Face = 'plain' | 'heavy';

export interface Letters {{
  /** How high a capital is, how much of a cell is over it, and how high the cells are, in pixels. */
  cap: number;
  over: number;
  line: number;
  /** For each letter the left and upper edge of its cell, how wide it is, where in it the letter begins, and how far it is from there to the next one. */
  letters: Readonly<Record<string, readonly [number, number, number, number, number]>>;
  /** Letters that stand closer together, or farther apart, by so many pixels. */
  pairs: Readonly<Record<string, number>>;
}}

/** The size of the picture. */
export const SHEET = {{ wide: {WIDE}, high: {high} }} as const;

/** The signs of the buttons and the face of the gorilla: left and upper edge, width and height. */
export const MARKS = {{
''' + ''.join(f'  {name}: {marks[name]},\n' for name in marks) + '''} as const;
export type Mark = keyof typeof MARKS;

export const LETTERS: Readonly<Record<Face, Letters>> = {
''' + ''.join(
        f'''  {face}: {{
    cap: {data['cap']},
    over: {data['over']},
    line: {data['line']},
    letters: {{
{rows(data['letters'].items())}
    }},
    pairs: {{
{rows(data['pairs'].items())}
    }},
  }},
''' for face, data in faces.items()) + '};\n'
    with open(os.path.join(GAME, 'src/ui/letters.ts'), 'w') as file:
        file.write(text)
    print(f"letters.png {WIDE} x {high}, {os.path.getsize(os.path.join(GAME, 'assets/ui/letters.png')) // 1024} KB, {sum(len(f['pairs']) for f in faces.values())} pairs")


main()
