import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRIP, closeHands } from '../src/golfer/grip';
import { readModel } from '../src/golfer/model';
import { BONES, HOLDS, ROWS, ballSpot, newPosed, poseGolfer, skeletonOf, type Moment, type Vec3 } from '../src/golfer/rig';

const file = readFileSync(new URL('../assets/person/person.glb', import.meta.url));
const model = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const skeleton = skeletonOf(model.joints);
const far = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Every moment of a swing, a small step apart. */
function* swing(): Generator<Moment> {
  for (let at = 0; at <= 1.1001; at += 0.05) yield { part: 'back', at };
  for (let at = 1.1; at >= -0.0001; at -= 0.05) yield { part: 'down', at: Math.max(0, at) };
  for (let at = 0; at <= 1.0001; at += 0.05) yield { part: 'through', at };
}

describe('the golfer', () => {
  it('has the bones the model was made with', () => {
    for (const bone of BONES) expect(model.joints[bone]).toBeDefined();
    expect(skeleton.upperArm).toBeGreaterThan(0.2);
    expect(skeleton.thigh).toBeGreaterThan(0.35);
  });

  it('stands to the ball with the club head behind it, and comes back to it', () => {
    for (const hold of Object.values(HOLDS)) {
      const ball = ballSpot(hold);
      const address = poseGolfer(skeleton, hold, { part: 'back', at: 0 }, newPosed());
      expect(far(address.club.head, { ...ball, z: address.club.head.z })).toBeLessThan(0.02);
      expect(address.club.head.z).toBeGreaterThan(0);
      expect(address.club.head.z).toBeLessThan(0.05);
      const impact = poseGolfer(skeleton, hold, { part: 'down', at: 0 }, newPosed());
      expect(far(impact.club.head, { ...ball, z: impact.club.head.z })).toBeLessThan(0.02);
      const after = poseGolfer(skeleton, hold, { part: 'through', at: 0 }, newPosed());
      expect(far(after.club.head, impact.club.head)).toBeLessThan(0.12);
      // The ball is in front of the golfer, a club's length away at most.
      expect(ball.y).toBeGreaterThan(0.3);
      expect(ball.y).toBeLessThan(1.2);
    }
  });

  it('keeps hold of the club all the way', () => {
    for (const hold of Object.values(HOLDS)) {
      for (const moment of swing()) {
        const posed = poseGolfer(skeleton, hold, moment, newPosed());
        // Neither hand ever lets go.
        expect(far(posed.wrists[0], posed.grips[0])).toBeLessThan(0.012);
        expect(far(posed.wrists[1], posed.grips[1])).toBeLessThan(0.012);
      }
    }
  });

  it('has its fingers closed round the grip', () => {
    const hands = [BONES.indexOf('handL'), BONES.indexOf('handR')] as const;
    const open = model.parts.arms!;
    const shut = closeHands(open, model.joints, hands);
    // In the hand's own space: how far each corner of the left hand is from the middle of the grip.
    const { handL: wrist, knuckleL, thumbL } = model.joints as Record<string, Vec3>;
    const less = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
    const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
    const unit = (a: Vec3): Vec3 => ({ x: a.x / Math.sqrt(dot(a, a)), y: a.y / Math.sqrt(dot(a, a)), z: a.z / Math.sqrt(dot(a, a)) });
    const d = unit(less(knuckleL!, wrist!));
    const thumb = less(thumbL!, wrist!);
    const t = unit(less(thumb, { x: d.x * dot(thumb, d), y: d.y * dot(thumb, d), z: d.z * dot(thumb, d) }));
    const p = { x: d.y * t.z - d.z * t.y, y: d.z * t.x - d.x * t.z, z: d.x * t.y - d.y * t.x };
    const place = (part: typeof open, i: number): { gap: number; high: number } => {
      const from = less({ x: part.position[i * 3]!, y: part.position[i * 3 + 1]!, z: part.position[i * 3 + 2]! }, wrist!);
      const high = dot(from, p) - GRIP.above;
      return { gap: Math.hypot((dot(from, d) - GRIP.along) * GRIP.sin - dot(from, t) * GRIP.cos, high), high };
    };
    let fingers = 0;
    for (let i = 0; i < open.position.length / 3; i += 1) {
      if (open.joints[i * 4] !== hands[0] || open.weights[i * 4]! < 255) continue;
      const before = place(open, i);
      if (before.high < 0.02) continue;
      const after = place(shut, i);
      fingers += 1;
      // Round the grip, which is about a centimetre thick to each side: pressed onto it a little, and not far off it.
      expect(after.gap).toBeGreaterThan(0.006);
      expect(after.gap).toBeLessThan(0.05);
    }
    expect(fingers).toBeGreaterThan(150);
    // The arm has not moved.
    for (let i = 0; i < open.position.length / 3; i += 1) if (!hands.includes(open.joints[i * 4]!)) expect(shut.position[i * 3]).toBe(open.position[i * 3]);
  });

  it('never swings the club head into the ground', () => {
    for (const hold of Object.values(HOLDS)) {
      for (const part of ['back', 'down', 'through'] as const) {
        for (let at = 0; at <= 1; at += 0.01) expect(poseGolfer(skeleton, hold, { part, at }, newPosed()).club.head.z).toBeGreaterThan(0.005);
      }
    }
  });

  it('only turns its bones: none is stretched, squashed or lost', () => {
    let worst = 0;
    for (const hold of Object.values(HOLDS)) {
      for (const moment of swing()) {
        const { bones } = poseGolfer(skeleton, hold, moment, newPosed());
        for (let bone = 0; bone < BONES.length; bone += 1) {
          const m = bones.subarray(bone * ROWS, bone * ROWS + ROWS);
          if (!m.every((value) => Number.isFinite(value))) worst = Infinity;
          const rows = [[m[0]!, m[1]!, m[2]!], [m[4]!, m[5]!, m[6]!], [m[8]!, m[9]!, m[10]!]];
          for (let a = 0; a < 3; a += 1) {
            for (let b = 0; b < 3; b += 1) {
              const dot = rows[a]![0]! * rows[b]![0]! + rows[a]![1]! * rows[b]![1]! + rows[a]![2]! * rows[b]![2]!;
              worst = Math.max(worst, Math.abs(dot - (a === b ? 1 : 0)));
            }
          }
        }
      }
    }
    expect(worst).toBeLessThan(1e-4);
  });

  it('moves smoothly: no part of the swing jumps', () => {
    for (const hold of Object.values(HOLDS)) {
      let before: ReturnType<typeof newPosed> | null = null;
      for (const moment of swing()) {
        const posed = poseGolfer(skeleton, hold, moment, newPosed());
        if (before) {
          expect(far(posed.club.grip, before.club.grip)).toBeLessThan(0.2);
          expect(far(posed.club.head, before.club.head)).toBeLessThan(0.75);
        }
        before = posed;
      }
    }
  });

  it('swings the club up behind its head and finishes facing the target', () => {
    const top = poseGolfer(skeleton, HOLDS.iron, { part: 'back', at: 1 }, newPosed());
    expect(top.club.grip.z).toBeGreaterThan(1.45);
    // The shaft points at the target, to the left.
    expect(top.club.shaft.x).toBeLessThan(-0.7);
    const finish = poseGolfer(skeleton, HOLDS.iron, { part: 'through', at: 1 }, newPosed());
    expect(finish.club.grip.z).toBeGreaterThan(1.4);
    expect(finish.club.grip.x).toBeLessThan(0);
    // A putt only rocks: the hands stay low.
    const putt = poseGolfer(skeleton, HOLDS.putter, { part: 'back', at: 1 }, newPosed());
    expect(putt.club.grip.z).toBeLessThan(1);
    expect(putt.club.head.z).toBeLessThan(0.25);
  });

  it('keeps its feet on the ground', () => {
    for (const moment of swing()) {
      const { bones } = poseGolfer(skeleton, HOLDS.wood, moment, newPosed());
      for (const side of [0, 1]) {
        const toes = model.joints[side === 0 ? 'toesL' : 'toesR']!;
        const m = bones.subarray((19 + side) * ROWS, (20 + side) * ROWS);
        const z = m[8]! * toes.x + m[9]! * toes.y + m[10]! * toes.z + m[11]!;
        expect(Math.abs(z - toes.z)).toBeLessThan(0.005);
      }
    }
  });
});
