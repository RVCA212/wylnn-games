/**
 * A very small software rasterizer and PNG writer, used to generate the
 * artwork of the sample games and the app icon without adding any
 * image tooling to the repository.
 */
import { crc32, deflateSync } from 'node:zlib';

export function hex(color, alpha = 1) {
  const value = color.replace('#', '');
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
    alpha,
  ];
}

export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

export class Canvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    // Premultiplied-free RGBA floats, alpha 0..1.
    this.pixels = new Float32Array(width * height * 4);
  }

  /** Blends `color` over the pixel with the given coverage (0..1). */
  blend(x, y, color, coverage) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const alpha = color[3] * coverage;
    if (alpha <= 0) return;
    const index = (y * this.width + x) * 4;
    const under = this.pixels[index + 3];
    const out = alpha + under * (1 - alpha);
    for (let channel = 0; channel < 3; channel += 1) {
      this.pixels[index + channel] =
        (color[channel] * alpha + this.pixels[index + channel] * under * (1 - alpha)) / (out || 1);
    }
    this.pixels[index + 3] = out;
  }

  /**
   * Fills the region where `inside(x, y)` is true, anti-aliased by sampling
   * each pixel 4x4 times. `colorAt` may be a color or a function of (x, y).
   */
  fill(bounds, inside, colorAt) {
    const [left, top, right, bottom] = bounds;
    const samples = 4;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(this.height, Math.ceil(bottom)); y += 1) {
      for (let x = Math.max(0, Math.floor(left)); x < Math.min(this.width, Math.ceil(right)); x += 1) {
        let hits = 0;
        for (let sy = 0; sy < samples; sy += 1) {
          for (let sx = 0; sx < samples; sx += 1) {
            if (inside(x + (sx + 0.5) / samples, y + (sy + 0.5) / samples)) hits += 1;
          }
        }
        if (hits === 0) continue;
        const color = typeof colorAt === 'function' ? colorAt(x + 0.5, y + 0.5) : colorAt;
        this.blend(x, y, color, hits / (samples * samples));
      }
    }
  }

  background(colorAt) {
    this.fill([0, 0, this.width, this.height], () => true, colorAt);
  }

  circle(cx, cy, radius, color) {
    this.fill([cx - radius, cy - radius, cx + radius, cy + radius], (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius, color);
  }

  ring(cx, cy, radius, thickness, color) {
    const inner = radius - thickness;
    this.fill([cx - radius, cy - radius, cx + radius, cy + radius], (x, y) => {
      const distance = (x - cx) ** 2 + (y - cy) ** 2;
      return distance <= radius * radius && distance >= inner * inner;
    }, color);
  }

  roundedRect(x, y, width, height, radius, color) {
    const r = Math.min(radius, width / 2, height / 2);
    this.fill([x, y, x + width, y + height], (px, py) => {
      const dx = Math.max(x + r - px, 0, px - (x + width - r));
      const dy = Math.max(y + r - py, 0, py - (y + height - r));
      return dx * dx + dy * dy <= r * r;
    }, color);
  }

  polygon(points, color) {
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    this.fill([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], (px, py) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }, color);
  }

  /** A line through `points` with round ends and joins. */
  polyline(points, thickness, color) {
    const half = thickness / 2;
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    this.fill([Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half], (px, py) => {
      for (let i = 0; i < points.length - 1; i += 1) {
        const [ax, ay] = points[i];
        const [bx, by] = points[i + 1];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        if ((px - (ax + dx * t)) ** 2 + (py - (ay + dy * t)) ** 2 <= half * half) return true;
      }
      return false;
    }, color);
  }

  /** A soft radial glow that fades to nothing at `radius`. */
  glow(cx, cy, radius, color) {
    this.fill([cx - radius, cy - radius, cx + radius, cy + radius], (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius, (x, y) => {
      const distance = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) / radius;
      const falloff = Math.max(0, 1 - distance) ** 2;
      return [color[0], color[1], color[2], color[3] * falloff];
    });
  }

  toPng() {
    const { width, height } = this;
    const raw = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y += 1) {
      const row = y * (width * 4 + 1);
      raw[row] = 0; // filter: none
      for (let x = 0; x < width; x += 1) {
        const source = (y * width + x) * 4;
        const target = row + 1 + x * 4;
        raw[target] = Math.round(Math.min(255, Math.max(0, this.pixels[source])));
        raw[target + 1] = Math.round(Math.min(255, Math.max(0, this.pixels[source + 1])));
        raw[target + 2] = Math.round(Math.min(255, Math.max(0, this.pixels[source + 2])));
        raw[target + 3] = Math.round(Math.min(1, Math.max(0, this.pixels[source + 3])) * 255);
      }
    }
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(data.length);
      const checksum = Buffer.alloc(4);
      checksum.writeUInt32BE(crc32(body) >>> 0);
      return Buffer.concat([length, body, checksum]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // bit depth
    header[9] = 6; // RGBA
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

/** Points of a star with `spikes` tips, first tip pointing up. */
export function starPoints(cx, cy, outer, inner, spikes = 5) {
  const points = [];
  for (let i = 0; i < spikes * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI * i) / spikes - Math.PI / 2;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return points;
}

export function verticalGradient(top, bottom, height) {
  return (_x, y) => mix(top, bottom, Math.min(1, Math.max(0, y / height)));
}
