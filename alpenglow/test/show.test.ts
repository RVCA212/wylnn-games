import { describe, expect, it } from 'vitest';
import { newProfile } from '../src/sim/profile';
import { again, createShow, enter, shownOf, stepShow, type Show, type Sign } from '../src/sim/show';
import type { Input } from '../src/sim/rider';
import { heightAt } from '../src/world/ground';
import { RUNS } from '../src/world/runs';
import { aim, both, flips, nobody, placeOf, type Thumbs } from './support/ride';

const FRAME = 1 / 60;
const each = RUNS.map(({ name, id }) => [name, id] as const);

/** Lets the pictures go by, and looks at each of them: the eye is over the snow, and nothing jumps but at a cut. */
function watch(show: Show, thumbs: Thumbs, until: number | ((show: Show) => boolean)): { signs: Sign[]; lowest: number; jolt: number } {
  const seen = { signs: [] as Sign[], lowest: Infinity, jolt: 0 };
  let before = { ...show.view };
  for (let i = 0; i < (typeof until === 'number' ? until / FRAME : 12000); i += 1) {
    if (typeof until !== 'number' && until(show)) break;
    const input: Input = { steer: 0, flip: false, slideX: 0, slideY: 0, ...thumbs(show.session) };
    stepShow(show, input, FRAME);
    show.session.cues.length = 0;
    const { camera, body, pose } = shownOf(show);
    for (const value of [camera.x, camera.y, camera.z, camera.yaw, camera.pitch, camera.roll, camera.fov, pose.x, pose.y, pose.z]) if (!Number.isFinite(value)) throw new Error('A picture without a place');
    if (body.rows.some((value) => !Number.isFinite(value))) throw new Error('A body without a place');
    seen.lowest = Math.min(seen.lowest, camera.z - heightAt(show.place.ground, camera.x, camera.y));
    if (!show.signs.includes('cut')) seen.jolt = Math.max(seen.jolt, Math.hypot(camera.x - before.x, camera.y - before.y, camera.z - before.z));
    before = { ...camera };
    seen.signs.push(...show.signs.splice(0));
  }
  return seen;
}

describe('the pictures from the title to the results', () => {
  it.each(each)('%s: title, gear, the ride, and the best trick again', (_, id) => {
    const show = createShow(placeOf(id), newProfile());
    expect(watch(show, nobody, 3).lowest).toBeGreaterThan(0.2);
    enter(show, 'gear');
    const gear = watch(show, nobody, 3);
    expect(gear.lowest).toBeGreaterThan(0.2);
    expect(gear.jolt).toBeLessThan(0.4);
    enter(show, 'title');
    watch(show, nobody, 1);

    enter(show, 'drop');
    const drop = watch(show, nobody, ({ scene }) => scene === 'run');
    expect(drop.signs).toEqual(['beep', 'beep']);
    expect(drop.jolt).toBeLessThan(0.6);
    expect(show.controls).toBe(1);

    const ride = watch(show, both(aim, flips(1)), ({ signs }) => signs.includes('finish'));
    expect(show.session.phase).toBe('done');
    expect(ride.lowest).toBeGreaterThan(0.4);
    // The camera follows as fast as the rider goes, and has no jolts.
    expect(ride.jolt).toBeLessThan(1.1);
    expect(show.controls).toBe(0);

    show.signs.length = 0;
    enter(show, 'result');
    const result = watch(show, nobody, 14);
    expect(result.lowest).toBeGreaterThan(0.2);
    // The film begins again and again, each time with a cut.
    expect(result.signs.filter((sign) => sign === 'cut').length).toBeGreaterThan(1);
    expect(show.replay).not.toBeNull();
  });

  it('shows the rider at the finish when there was no trick', () => {
    const show = createShow(placeOf('first-chair'), newProfile());
    enter(show, 'drop');
    watch(show, nobody, ({ signs }) => signs.includes('finish'));
    enter(show, 'result');
    expect(show.replay).toBeNull();
    expect(watch(show, nobody, 4).lowest).toBeGreaterThan(0.2);
  });

  it('begins anew with the same mountain', () => {
    const profile = newProfile();
    const show = createShow(placeOf('first-chair'), profile);
    enter(show, 'drop');
    watch(show, both(aim, flips(1)), 20);
    profile.stance = -1;
    again(show, profile);
    enter(show, 'drop');
    expect(show.session.score).toBe(0);
    const { signs } = watch(show, nobody, ({ scene }) => scene === 'run');
    expect(signs).toEqual(['beep', 'beep']);
    expect(show.session.rider.stance).toBe(-1);
    expect(show.session.rider.y).toBeLessThan(5);
  });
});
