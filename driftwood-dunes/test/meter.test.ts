import { describe, expect, it } from 'vitest';
import { levelOf } from '../src/sim/clubs';
import { DISPLAY_LAG, MOST_POWER, cancel, learnHabit, newMeter, press, reading, tick } from '../src/sim/meter';

const pro = levelOf('pro');

describe('the swing meter', () => {
  it('makes a swing of three taps', () => {
    const meter = newMeter(pro, 0.9, 0.2);
    expect(press(meter, 10)).toBe('started');
    expect(reading(meter, 10.5).power).toBeCloseTo(0.5);
    expect(press(meter, 10 + 0.8 * pro.back + DISPLAY_LAG)).toBe('top');
    expect(meter.power).toBeCloseTo(0.8);
    const due = meter.toppedAt + pro.down;
    expect(reading(meter, meter.toppedAt + pro.down / 2).down).toBeCloseTo(0.5);
    expect(press(meter, due + 0.02)).toBe('struck');
    expect(meter.timing).toBeCloseTo(0.02);
    expect(meter.missed).toBe(false);
    expect(press(meter, due + 1)).toBe('none');
  });

  it('always takes the same time from the top to the ball, whatever the power', () => {
    for (const power of [0.3, 0.7, 1]) {
      const meter = newMeter(pro, power, 0.2);
      press(meter, 0);
      press(meter, power * pro.back + DISPLAY_LAG);
      expect(reading(meter, meter.toppedAt + pro.down).down).toBeCloseTo(1);
    }
  });

  it('gives the mark to a tap that is close enough to it', () => {
    const meter = newMeter(pro, 0.75, 0.2);
    press(meter, 0);
    press(meter, (0.75 + pro.snap * 0.8) * pro.back + DISPLAY_LAG);
    expect(meter.power).toBe(0.75);
    const tour = newMeter(levelOf('tour'), 0.75, 0.2);
    press(tour, 0);
    press(tour, 0.757 * tour.level.back + DISPLAY_LAG);
    expect(tour.power).toBeCloseTo(0.757);
  });

  it('runs on past full power, and no further than that', () => {
    const meter = newMeter(pro, 1, 0.2);
    press(meter, 0);
    expect(reading(meter, pro.back * 1.05).power).toBeCloseTo(1.05);
    expect(reading(meter, pro.back * 1.3).power).toBe(MOST_POWER);
  });

  it('calls a swing off when the backswing is held too long, or with two taps on top of each other', () => {
    const held = newMeter(pro, 1, 0.2);
    press(held, 0);
    expect(tick(held, pro.back)).toBe('none');
    expect(tick(held, pro.back * MOST_POWER + 0.5)).toBe('cancelled');
    expect(held.phase).toBe('ready');
    const twice = newMeter(pro, 1, 0.2);
    press(twice, 0);
    expect(press(twice, 0.05)).toBe('cancelled');
    expect(twice.phase).toBe('ready');
  });

  it('strikes by itself, late, when the third tap never comes', () => {
    const meter = newMeter(pro, 1, 0.15);
    press(meter, 0);
    press(meter, 0.9);
    expect(tick(meter, 0.9 + pro.down + 0.1)).toBe('none');
    expect(tick(meter, 0.9 + pro.down + 0.16)).toBe('struck');
    expect(meter.missed).toBe(true);
    expect(meter.timing).toBe(0.15);
  });

  it('can be called off before the strike, as a pause does', () => {
    const meter = newMeter(pro, 1, 0.2);
    press(meter, 0);
    press(meter, 0.9);
    cancel(meter);
    expect(meter.phase).toBe('ready');
  });

  it('learns that a player always taps a little late, and allows for it', () => {
    let habit = 0;
    for (let i = 0; i < 40; i += 1) {
      const meter = newMeter(pro, 1, 0.2, habit);
      press(meter, 0);
      press(meter, 0.9);
      press(meter, 0.9 + pro.down + 0.03);
      habit = learnHabit(habit, pro, meter.timing, meter.missed);
    }
    expect(habit).toBeGreaterThan(0.025);
    expect(habit).toBeLessThan(0.035);
    // A swing that missed altogether teaches nothing.
    expect(learnHabit(0.01, pro, 0.3, false)).toBe(0.01);
    expect(learnHabit(0.01, pro, 0.02, true)).toBe(0.01);
  });
});
