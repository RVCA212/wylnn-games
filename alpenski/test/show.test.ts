import { describe, expect, it } from 'vitest';
import { newProfile } from '../src/sim/profile';
import { IDLE, createShow, enter, stepShow } from '../src/sim/show';
import type { Input } from '../src/sim/rider';
import { FRAME, place } from './play';

const show = (lessons: string[] = []) => createShow(place, { ...newProfile(), lessons });
const pass = (now: ReturnType<typeof show>, seconds: number, input: Input = IDLE): void => {
  for (let t = 0; t < seconds; t += FRAME) stepShow(now, input, FRAME);
};

describe('the show', () => {
  it('goes from the title down the park to the results', () => {
    const now = show();
    pass(now, 1);
    expect(now.controls).toBe(0);
    enter(now, 'drop');
    pass(now, 2);
    expect(now.scene).toBe('run');
    expect(now.controls).toBe(1);
    pass(now, 40);
    expect(now.signs).toEqual(['beep', 'beep', 'finish']);
    enter(now, 'result');
    pass(now, 3);
    expect(now.session.rider.speed).toBe(0);
    const { x, y, z, yaw, pitch, fov } = now.view;
    expect([x, y, z, yaw, pitch, fov].every(Number.isFinite)).toBe(true);
  });
  it('keeps its distance from the skier on the way back from the outfits', () => {
    const now = show();
    enter(now, 'gear');
    pass(now, 3);
    enter(now, 'title');
    for (let t = 0; t < 1.5; t += FRAME) {
      stepShow(now, IDLE, FRAME);
      expect(Math.hypot(now.view.x - now.session.rider.x, now.view.y - now.session.rider.y)).toBeGreaterThan(3);
    }
  });
});

describe('the coach', () => {
  it('says how to steer, and never again once it is known', () => {
    const now = show();
    enter(now, 'drop');
    pass(now, 2);
    expect(now.coach.advice?.lesson).toBe('steer');
    pass(now, 1, { ...IDLE, steer: 0.6 });
    expect(now.coach.known.has('steer')).toBe(true);
    expect(now.coach.advice?.lesson).not.toBe('steer');
  });
  it('tells to hold before the first jump', () => {
    const now = show(['steer', 'across', 'hop']);
    enter(now, 'drop');
    for (let t = 0; t < 30 && now.session.rider.y < 150; t += FRAME) stepShow(now, IDLE, FRAME);
    expect(now.coach.advice?.lesson).toBe('hold');
  });
});
