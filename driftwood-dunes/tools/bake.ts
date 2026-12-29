/**
 * Everything `make-course.mjs` writes into `assets/course`, worked out from the course as it is written down.
 */
import { FENCE, LAKE, LAND } from '../src/course/layout';
import { TREE_NUMBERS, makeLand, type Land } from '../src/course/land';
import { clamp, smoothstep } from '../src/course/math';
import { EDGE_REACH, PICTURE, slopeTone } from '../src/course/pictures';
import { FIRST_CUT, FRINGE, wildAt, type Turf } from '../src/course/shapes';
import type { Surface } from '../src/course/types';
import { HIGH, LOW, course, groundAt, inland, lowestShore, plantTrees } from './terrain';
import { blobEdge } from '../src/course/shapes';

export { EDGE_REACH, LAND, PICTURE, course };

export function bakeLand(): Land {
  const columns = LAND.width + 1;
  const rows = LAND.depth + 1;
  const step = (HIGH - LOW) / 65535;
  const heights = new Uint16Array(columns * rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < columns; c += 1) heights[r * columns + c] = Math.round((groundAt(LAND.x0 + c, LAND.z0 + r) - LOW) / step);
  }
  const bare = makeLand(heights, columns, rows, LOW, step, []);
  return makeLand(heights, columns, rows, LOW, step, plantTrees(bare.heightAt));
}

/** The land as a binary glTF file that holds only numbers. */
export function packLand(land: Land): Uint8Array {
  const heightBytes = land.heights.byteLength + ((4 - (land.heights.byteLength % 4)) % 4);
  const trees = new Float32Array(land.trees.length * TREE_NUMBERS);
  land.trees.forEach((tree, i) => trees.set([tree.x, tree.z, tree.y, tree.height, tree.radius, tree.kind], i * TREE_NUMBERS));
  const binaryLength = heightBytes + trees.byteLength;
  const json = JSON.stringify({
    asset: { version: '2.0', generator: 'Driftwood Dunes, tools/make-course.mjs' },
    buffers: [{ byteLength: binaryLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: land.heights.byteLength },
      { buffer: 0, byteOffset: heightBytes, byteLength: trees.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5123, count: land.heights.length, type: 'SCALAR' },
      { bufferView: 1, componentType: 5126, count: trees.length, type: 'SCALAR' },
    ],
    extras: { land: { columns: land.columns, rows: land.rows, low: land.low, step: land.step, trees: land.trees.length } },
  });
  const jsonLength = json.length + ((4 - (json.length % 4)) % 4);
  const bytes = new Uint8Array(12 + 8 + jsonLength + 8 + binaryLength);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.fill(0x20, 20, 20 + jsonLength);
  for (let i = 0; i < json.length; i += 1) bytes[20 + i] = json.charCodeAt(i);
  const binary = 20 + jsonLength;
  view.setUint32(binary, binaryLength, true);
  view.setUint32(binary + 4, 0x004e4942, true);
  bytes.set(new Uint8Array(land.heights.buffer, land.heights.byteOffset, land.heights.byteLength), binary + 8);
  bytes.set(new Uint8Array(trees.buffer), binary + 8 + heightBytes);
  return bytes;
}

const byte = (value: number): number => Math.round(clamp(value, 0, 1) * 255);

/**
 * Two pictures for the renderer.
 * Turf: red is the fairway, green the green, blue the sand. 128 is the edge, brighter is inside.
 * Relief: red and green are the slope toward the east and the south (see `slopeTone`), blue is where the tall grass grows.
 */
export function paint(land: Land): { turf: Uint8Array; relief: Uint8Array } {
  const [width, height] = PICTURE;
  const turf = new Uint8Array(width * height * 3);
  const relief = new Uint8Array(width * height * 3);
  const at: Turf = { fair: 0, green: 0, sand: 0, tee: 0, hole: -1 };
  const slope = { x: 0, z: 0 };
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const x = LAND.x0 + ((px + 0.5) / width) * LAND.width;
      const z = LAND.z0 + ((py + 0.5) / height) * LAND.depth;
      const i = (py * width + px) * 3;
      land.course.turfAt(x, z, at);
      turf[i] = byte(0.5 - at.fair / (2 * EDGE_REACH));
      turf[i + 1] = byte(0.5 - at.green / (2 * EDGE_REACH));
      turf[i + 2] = byte(0.5 - at.sand / (2 * EDGE_REACH));
      land.slopeAt(x, z, slope);
      relief[i] = byte(slopeTone(slope.x));
      relief[i + 1] = byte(slopeTone(slope.z));
      relief[i + 2] = byte(wildAt(x, z, at.fair));
    }
  }
  return { turf, relief };
}

const COLOURS: Record<Surface, readonly [number, number, number]> = {
  tee: [112, 196, 120],
  fairway: [98, 178, 92],
  fringe: [118, 200, 110],
  green: [150, 226, 130],
  semi: [84, 150, 80],
  rough: [70, 124, 68],
  fescue: [150, 140, 84],
  sand: [236, 220, 170],
  water: [60, 120, 190],
  out: [90, 80, 80],
};

/** A map to look at: every surface in its own colour, with the light from the north-west. `scale` is pixels a metre. */
export function preview(land: Land, scale: number): { pixels: Uint8Array; width: number; height: number; notes: string } {
  const width = Math.round(LAND.width * scale);
  const height = Math.round(LAND.depth * scale);
  const pixels = new Uint8Array(width * height * 3);
  const slope = { x: 0, z: 0 };
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const x = LAND.x0 + (px + 0.5) / scale;
      const z = LAND.z0 + (py + 0.5) / scale;
      const surface = land.surfaceAt(x, z);
      const h = land.heightAt(x, z);
      land.slopeAt(x, z, slope);
      let light = clamp(0.82 + (slope.x + slope.z) * 1.6, 0.35, 1.3);
      // Height lines every two metres, and a darker sea where it is deep.
      if (surface !== 'water' && Math.abs(h / 2 - Math.round(h / 2)) < 0.03 / Math.max(0.02, Math.hypot(slope.x, slope.z)) / 8) light *= 0.9;
      if (surface === 'water') light = 0.75 + 0.25 * smoothstep(-5, 0, h - land.waterAt(x, z));
      const colour = COLOURS[surface];
      const i = (py * width + px) * 3;
      pixels[i] = clamp(colour[0] * light, 0, 255);
      pixels[i + 1] = clamp(colour[1] * light, 0, 255);
      pixels[i + 2] = clamp(colour[2] * light, 0, 255);
    }
  }
  const dot = (x: number, z: number, size: number, colour: readonly [number, number, number]) => {
    const cx = Math.round((x - LAND.x0) * scale);
    const cy = Math.round((z - LAND.z0) * scale);
    const reach = Math.max(1, Math.round(size * scale));
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        if (dx * dx + dy * dy > reach * reach || cx + dx < 0 || cy + dy < 0 || cx + dx >= width || cy + dy >= height) continue;
        pixels.set(colour, ((cy + dy) * width + cx + dx) * 3);
      }
    }
  };
  for (const tree of land.trees) dot(tree.x, tree.z, tree.radius * 0.8, tree.kind === 1 ? [40, 84, 60] : [28, 70, 44]);
  let notes = '';
  for (const hole of land.course.holes) {
    for (let i = 0; i < hole.marks.length; i += 3) dot(hole.line[i * 2]!, hole.line[i * 2 + 1]!, 0.4, [255, 255, 255]);
    for (const pin of hole.pins) dot(pin.x, pin.z, 0.9, [220, 40, 40]);
    const tx = (hole.tee.x - LAND.x0) * scale;
    const ty = (hole.tee.z - LAND.z0) * scale;
    notes += `<text x="${tx + 8}" y="${ty - 6}" font-size="${22 * Math.max(1, scale)}" font-family="sans-serif" font-weight="700" fill="#fff" stroke="#000" stroke-width="0.8">${hole.index + 1}</text>`;
  }
  const fenceY = (FENCE.north - LAND.z0) * scale;
  const fenceX = (FENCE.east - LAND.x0) * scale;
  notes += `<path d="M0 ${fenceY} H${fenceX} V${height}" fill="none" stroke="#fff" stroke-dasharray="6 6" stroke-width="1.5"/>`;
  return { pixels, width, height, notes };
}

/** Facts about the course, for the tool to print. */
export function report(land: Land): string {
  const lines: string[] = [];
  let total = 0;
  let par = 0;
  for (const hole of land.course.holes) {
    const tee = land.heightAt(hole.tee.x, hole.tee.z);
    const green = land.heightAt(hole.green.x, hole.green.z);
    total += hole.length;
    par += hole.par;
    lines.push(
      `${String(hole.index + 1).padStart(2)} ${hole.name.padEnd(13)} par ${hole.par}  ${hole.length.toFixed(0).padStart(4)} m ${(hole.length / 0.9144).toFixed(0).padStart(4)} yd` +
        `  tee ${tee.toFixed(1).padStart(5)} m  green ${green.toFixed(1).padStart(5)} m  (${green - tee >= 0 ? '+' : ''}${(green - tee).toFixed(1)})`,
    );
  }
  lines.push(`   total ${total.toFixed(0)} m, ${(total / 0.9144).toFixed(0)} yards, par ${par}, ${land.trees.length} trees`);
  lines.push(`   lake at ${LAKE.level} m; the land around it is nowhere lower than ${lowestShore().toFixed(2)} m`);
  lines.push(...crowded(land));
  return lines.join('\n');
}

/** Bunkers that touch a green, a tee, a fairway they should not, or each other. */
function crowded(land: Land): string[] {
  const lines: string[] = [];
  for (const hole of land.course.holes) {
    hole.bunkers.forEach((one, i) => {
      let nearGreen = Infinity;
      for (let k = 0; k < 48; k += 1) {
        const angle = (k / 48) * Math.PI * 2;
        // Walk out from the middle until the edge.
        let far = 0;
        while (blobEdge(one, one.x + Math.cos(angle) * far, one.z + Math.sin(angle) * far) < 0 && far < 30) far += 0.25;
        const x = one.x + Math.cos(angle) * far;
        const z = one.z + Math.sin(angle) * far;
        for (const other of land.course.holes) nearGreen = Math.min(nearGreen, blobEdge(other.green, x, z));
      }
      if (nearGreen < 1.6) lines.push(`   hole ${hole.index + 1}: bunker ${i + 1} is ${nearGreen.toFixed(1)} m from a green`);
    });
    for (const pin of hole.pins) {
      const edge = -blobEdge(hole.green, pin.x, pin.z);
      const slope = land.slopeAt(pin.x, pin.z, { x: 0, z: 0 });
      const steep = Math.hypot(slope.x, slope.z) * 100;
      if (edge < 3.5 || steep > 3.2) lines.push(`   hole ${hole.index + 1}: a pin is ${edge.toFixed(1)} m from the edge on a ${steep.toFixed(1)} % slope`);
    }
  }
  return lines;
}

export { FIRST_CUT, FRINGE, inland };
