/** The mark of the game: the two peaks of Alpenglow, and the name in slanted capitals. */

/** The peaks on a square of 96, as in `tools/bake-icons.mjs` of Alpenglow. Their foot is at 80. */
const PEAKS = 'M4 80 L34 24 Q38 17 42 24 L52 42 L62 27 Q66 21 70 27 L93 74 Q95 80 89 80 Z M38 36 L29 53 L36 49 L41 55 L47 50 Z';
const BOX = { x: 4, y: 20, w: 90, h: 60 };
export const NAME = 'ALPENSKI';
export const FONT = '"Liberation Sans", Arial, sans-serif';

/** Draws the peaks round (x, y), `wide` across. With `edge` they get a border, and their snow is filled with it. */
export function peaks(g, x, y, wide, color, edge) {
  const k = wide / BOX.w, path = new Path2D(PEAKS);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.translate(-BOX.x - BOX.w / 2, -BOX.y - BOX.h / 2);
  if (edge) {
    g.fillStyle = g.strokeStyle = edge;
    g.lineJoin = 'round';
    g.lineWidth = 6;
    g.stroke(path);
    g.fill(new Path2D(PEAKS.slice(0, PEAKS.indexOf('Z') + 1)));
  }
  g.fillStyle = color;
  g.fill(path, 'evenodd');
  g.restore();
}

/** Writes the name round (x, y), `wide` across. */
export function word(g, x, y, wide, color) {
  g.save();
  g.font = `italic bold 100px ${FONT}`;
  const size = g.measureText(NAME), left = -size.actualBoundingBoxLeft, k = wide / (size.actualBoundingBoxRight - left);
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = color;
  g.fillText(NAME, -left - wide / k / 2, size.actualBoundingBoxAscent / 2);
  g.restore();
}

/** The peaks over the name, in a field of `w` by `h`. */
export function both(g, w, h, color, nameColor = color) {
  const wide = Math.min(w * 0.96, h * 1.25);
  peaks(g, w / 2, h / 2 - wide * 0.12, wide * 0.62, color);
  word(g, w / 2, h / 2 + wide * 0.22, wide, nameColor);
}
