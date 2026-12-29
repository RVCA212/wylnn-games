import { describe, expect, it } from 'vitest';
import { DISPLAY_LAG } from '../src/sim/meter';
import { newPlay, setClub, setCurve, skipIntro, step, tap, type Play } from '../src/sim/play';
import { newRound } from '../src/sim/round';
import { far, hill, near, windSpeed } from '../src/ui/format';
import { buildHud } from '../src/ui/hudModel';
import { theLand } from './support/land';

const land = theLand();
const FRAME = 1 / 60;

function swing(play: Play, now: { t: number }, late: number): void {
  tap(play, now.t);
  const top = now.t + play.plan.power * play.level.back + DISPLAY_LAG;
  while (now.t + FRAME < top) step(play, FRAME, (now.t += FRAME));
  tap(play, top);
  const strike = top + play.level.down + late;
  while (now.t + FRAME < strike) step(play, FRAME, (now.t += FRAME));
  tap(play, strike);
}

describe('numbers for golfers', () => {
  it('writes distances in yards and feet, or in metres', () => {
    expect(far(137.16, 'yards')).toBe('150 yd');
    expect(far(137.16, 'metres')).toBe('137 m');
    expect(near(7, 'yards')).toBe('23 ft');
    expect(near(0.3, 'yards')).toBe('12 in');
    expect(near(0.01, 'yards')).toBe('1 in');
    expect(near(7.04, 'metres')).toBe('7.0 m');
    expect(near(14.6, 'metres')).toBe('15 m');
    expect(near(0.4, 'metres')).toBe('40 cm');
    expect(windSpeed(5, 'yards')).toBe('11 mph');
    expect(windSpeed(5, 'metres')).toBe('18 km/h');
    expect(hill(3, 'yards')).toBe('10 ft uphill');
    expect(hill(-3.4, 'metres')).toBe('3 m downhill');
    expect(hill(0.1, 'metres')).toBe('');
  });
});

describe('the panels', () => {
  it('say what the golfer needs to know on the tee', () => {
    const play = newPlay(land, newRound({ holes: [0], level: 'casual', weather: 'breeze', seed: 2 }, land));
    skipIntro(play);
    const hud = buildHud(play, 'yards', 'behind', 0, 0);
    expect(hud.holeNumber).toBe(1);
    expect(hud.par).toBe(land.course.holes[0]!.par);
    expect(hud.stroke).toBe(1);
    expect(hud.total).toBe('E');
    expect(hud.lie).toBe('On the tee');
    expect(hud.club).toBe('Driver');
    expect(hud.carry).toMatch(/^\d+ yd$/);
    expect(hud.toPin).toMatch(/^\d+ yd$/);
    expect(hud.canLonger).toBe(false);
    expect(hud.canShorter).toBe(true);
    expect(hud.types.map((type) => type.id)).toEqual(['full', 'punch']);
    expect(hud.shape).toBe(0);
    expect(hud.changed).toBe(false);
    expect(hud.windSpeed).toMatch(/^\d+ mph$/);
    expect(hud.windTurn % 5).toBe(0);
    expect(['HELPING', 'AGAINST', 'FROM LEFT', 'FROM RIGHT']).toContain(hud.windWord);
    expect(hud.tip.length).toBeGreaterThan(5);
    expect(hud.hint).toContain('SWING');
    expect(hud.swing).toBeNull();
    expect(hud.result).toBeNull();
    // The same moment gives the same key, another one another.
    expect(buildHud(play, 'yards', 'behind', 0, 0).key).toBe(hud.key);
    setCurve(play, 1);
    const shaped = buildHud(play, 'yards', 'behind', 0, 0);
    expect(shaped.key).not.toBe(hud.key);
    expect(shaped.changed).toBe(true);
    expect(buildHud(play, 'metres', 'behind', 0, 0).carry).toMatch(/^\d+ m$/);
    // The wind arrow turns with the camera.
    expect(buildHud(play, 'yards', 'behind', 1, 0).windTurn).not.toBe(shaped.windTurn);
    // Players who know the game are not told how to swing.
    expect(buildHud(play, 'yards', 'behind', 0, 30).hint).toBe('');
  });

  it('tell how a swing was, and where the ball went', () => {
    const words = (late: number): { title: string; detail: string; tone: number } => {
      const play = newPlay(land, newRound({ holes: [0], level: 'pro', weather: 'still', seed: 2 }, land));
      skipIntro(play);
      setClub(play, '7i');
      const now = { t: 10 };
      swing(play, now, late);
      while (play.phase === 'swing') step(play, FRAME, (now.t += FRAME));
      const hud = buildHud(play, 'yards', 'behind', 0, 3);
      expect(hud.phase).toBe('flight');
      if (late === 0) {
        while (play.phase === 'flight') step(play, FRAME, (now.t += FRAME));
        const after = buildHud(play, 'yards', 'behind', 0, 3);
        expect(after.result!.title.length).toBeGreaterThan(3);
        expect(after.result!.detail).toMatch(/\d+ yd · \d+ yd to the hole/);
      }
      return hud.swing!;
    };
    expect(words(0)).toEqual({ title: 'Perfect', detail: '', tone: 1 });
    const early = words(-0.05);
    expect(early.detail).toContain('Early');
    expect(['Good', 'Pulled', 'Hooked']).toContain(early.title);
    expect(early.tone).toBeLessThan(1);
    const late = words(0.05);
    expect(late.detail).toContain('Late');
    expect(['Good', 'Pushed', 'Sliced']).toContain(late.title);
    expect(words(0.08).title).toBe('Sliced');
    expect(words(-0.08).title).toBe('Hooked');
    expect(words(-0.16).title).toBe('Fat');
    expect(words(0.16).title).toBe('Thin');
    expect(words(0.5).title).toBe('Too late');
  });

  it('speak of feet on the green and offer no shapes for a putt', () => {
    const round = newRound({ holes: [4], level: 'casual', weather: 'still', seed: 2 }, land);
    const pin = land.course.holes[4]!.pins[(2 + 8) % land.course.holes[4]!.pins.length]!;
    round.ball = { x: pin.x + 4, z: pin.z + 2 };
    round.strokes = 2;
    const play = newPlay(land, round);
    const hud = buildHud(play, 'yards', 'behind', 0, 0);
    expect(hud.clubId).toBe('P');
    expect(hud.toPin).toMatch(/^\d+ ft$/);
    expect(hud.carry).toMatch(/^\d+ ft$/);
    expect(hud.shape).toBeNull();
    expect(hud.types).toEqual([{ id: 'putt', name: 'Putt' }]);
    expect(hud.stroke).toBe(3);
    expect(hud.canRelief).toBe(true);
  });
});
