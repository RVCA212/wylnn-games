import { describe, expect, it } from 'vitest';
import { DOWN, toScreen } from '../src/draw/camera';
import { RISE } from '../src/draw/mesh';
import { BUILDINGS, TICK_RATE, UNITS } from '../src/sim/defs';
import { BERRIES, TREE } from '../src/sim/map';
import { addBuilding, addUnit, index, removeBuilding, removeUnit, type Unit, type World } from '../src/sim/world';
import { LONG_PRESS, createRecognizer } from '../src/ui/gestures';
import { buildHud } from '../src/ui/hudModel';
import { act, advance, createSession, destinations, handleGesture, knows, layout, placementFits, ringed, type Cue, type Session } from '../src/ui/session';
import { flatWorld, holdOf, settlersOf } from './helpers';

const WIDTH = 800;
const HEIGHT = 400;
const MINIMAP = { x: 10, y: 290, width: 100, height: 100 };

interface Fixture {
  world: World;
  session: Session;
  cues: Cue[];
}

function open(world: World = flatWorld()): Fixture {
  const cues: Cue[] = [];
  const session = createSession(world, null, (cue) => cues.push(cue));
  layout(session, WIDTH, HEIGHT, MINIMAP);
  return { world, session, cues };
}

/** A tap on the map position (x, y). */
function tapAt(session: Session, x: number, y: number): void {
  const screen = toScreen(session.camera, session.width, session.height, x, y);
  handleGesture(session, { type: 'down', x: screen.x, y: screen.y });
  handleGesture(session, { type: 'tap', x: screen.x, y: screen.y });
}

function tapUnit(session: Session, unit: Unit): void {
  tapAt(session, unit.x, unit.y);
}

/** A tap that is `above` tiles up the screen from the map position (x, y). */
function tapAbove(session: Session, x: number, y: number, above: number): void {
  const screen = toScreen(session.camera, session.width, session.height, x, y);
  handleGesture(session, { type: 'down', x: screen.x, y: screen.y - above * session.camera.zoom });
  handleGesture(session, { type: 'tap', x: screen.x, y: screen.y - above * session.camera.zoom });
}

/**
 * A finger that goes from one map position to the next, and lifts at the last
 * one unless `lift` is false. Without the pencil it holds still first, which
 * starts a line as well.
 */
function drawLine(session: Session, points: Array<[number, number]>, lift: boolean = true): void {
  const recognizer = createRecognizer();
  const feed = (gestures: ReturnType<typeof recognizer.tick>) => gestures.forEach((gesture) => handleGesture(session, gesture));
  const usesPencil = session.pencil;
  points.forEach(([x, y], at) => {
    const screen = toScreen(session.camera, session.width, session.height, x, y);
    feed(recognizer.touches([{ id: 1, x: screen.x, y: screen.y }], at * 0.01, usesPencil));
    if (at === 0 && !usesPencil) feed(recognizer.tick(LONG_PRESS));
  });
  if (lift) feed(recognizer.touches([], 1, usesPencil));
}

/** The corners of a rectangle, as a line around it that the player does not quite close. */
const around = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const labels = (session: Session) => buildHud(session).buttons.map((button) => button.label);
const buttonOf = (session: Session, key: string) => buildHud(session).buttons.find((button) => button.key === key);
const texts = (session: Session) => session.toasts.map((toast) => toast.text);
const seconds = (session: Session, count: number) => {
  for (let i = 0; i < count * TICK_RATE; i += 1) advance(session, 1 / TICK_RATE);
};

describe('selecting', () => {
  it('starts with a view of the hold and nothing selected', () => {
    const { session, world } = open();
    const hold = holdOf(world, 0);
    expect(session.camera).toMatchObject({ x: hold.tx + 1.5, y: hold.ty + 1.5 });
    expect(buildHud(session)).toMatchObject({ title: '', buttons: [], pop: 4, popCap: 6, era: 'Ember Era', idle: 4, army: 0 });
  });

  it('selects the settler under a tap and offers its buttons', () => {
    const { session, world, cues } = open();
    const settler = settlersOf(world, 0)[1]!;
    tapUnit(session, settler);
    expect([...session.selectedUnits]).toEqual([settler.id]);
    expect(buildHud(session)).toMatchObject({ title: 'Settler', detail: 'Nothing to do', health: 1 });
    expect(labels(session)).toEqual(['Build', 'Stop']);
    expect(cues).toEqual(['select']);
  });

  it('finds a unit by its head as well as by its feet, also with others selected', () => {
    const { session, world } = open();
    const warden = addUnit(world, 0, 'warden', 9, 23);
    const rider = addUnit(world, 0, 'rider', 12, 23);
    tapAbove(session, warden.x, warden.y, UNITS.warden.tall * RISE);
    expect([...session.selectedUnits]).toEqual([warden.id]);
    tapAbove(session, rider.x, rider.y, UNITS.rider.tall * RISE);
    expect([...session.selectedUnits]).toEqual([rider.id]);
    // The land above the head is still land.
    tapAbove(session, warden.x, warden.y, UNITS.warden.tall * RISE + 0.6);
    expect([...session.selectedUnits]).toEqual([rider.id]);
    expect(rider.order).toMatchObject({ kind: 'move' });
  });

  it('finds a building by its roof, and the land behind a low one above it', () => {
    const { session, world } = open();
    const hold = holdOf(world, 0);
    const field = addBuilding(world, 0, 'field', hold.tx + 6, hold.ty, true);
    const warden = addUnit(world, 0, 'warden', hold.tx - 2, hold.ty + 5);
    // The roof of the hall is over the land north-west of the hold on screen.
    tapAbove(session, hold.tx - 0.2, hold.ty + 1.2, 0);
    expect(session.selectedBuilding).toBe(hold.id);
    tapAbove(session, field.tx + 0.3, field.ty + 1.9, 0.3);
    expect(session.selectedBuilding).toBe(field.id);
    // A field is low: a finger high over it is on the land behind it.
    tapUnit(session, warden);
    tapAbove(session, field.tx + 0.3, field.ty + 1.9, 1);
    expect(session.selectedBuilding).toBe(0);
    const back = 1 / (2 * DOWN);
    expect(warden.order).toMatchObject({ kind: 'move', flag: { x: expect.closeTo(field.tx + 0.3 - back, 5), y: expect.closeTo(field.ty + 1.9 - back, 5) } });
  });

  it('finds a tree by its crown', () => {
    const world = flatWorld();
    const hold = holdOf(world, 0);
    const tree = (hold.ty + 6) * world.size + hold.tx + 6;
    world.terrain[tree] = TREE;
    world.amount[tree] = 100;
    index(world);
    const { session } = open(world);
    const settler = settlersOf(world, 0)[0]!;
    session.vision.explored[tree] = 1;
    tapUnit(session, settler);
    tapAbove(session, hold.tx + 6.5, hold.ty + 6.5, 1.2);
    expect(settler.order).toMatchObject({ kind: 'gather', tile: tree });
  });

  it('selects the hold under a tap and offers what it can make', () => {
    const { session, world } = open();
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    expect(session.selectedBuilding).toBe(hold.id);
    expect(buildHud(session).title).toBe('Hold, level 1');
    expect(labels(session)).toEqual(['Settler', 'Upgrade', 'Hearth Era', 'Hide settlers', 'Rally']);
  });

  it('takes every unit of a kind on screen with a second tap', () => {
    const { session, world } = open();
    const [first] = settlersOf(world, 0);
    // One settler far away, off the screen.
    const far = addUnit(world, 0, 'settler', 28, 28);
    tapUnit(session, first!);
    advance(session, 0.1);
    tapUnit(session, first!);
    expect(session.selectedUnits.size).toBe(4);
    expect(session.selectedUnits.has(far.id)).toBe(false);
    expect(buildHud(session).title).toBe('4 Settlers');
  });


  it('forgets a selected unit that dies and a selected building that falls', () => {
    const { session, world } = open();
    const settler = settlersOf(world, 0)[0]!;
    tapUnit(session, settler);
    removeUnit(world, settler);
    seconds(session, 0.2);
    expect(session.selectedUnits.size).toBe(0);
    expect(buildHud(session).title).toBe('');

    const hut = addBuilding(world, 0, 'hut', 10, 20, true);
    session.vision.explored.fill(1);
    tapAt(session, 11, 21);
    expect(session.selectedBuilding).toBe(hut.id);
    removeBuilding(world, hut);
    seconds(session, 0.2);
    expect(session.selectedBuilding).toBe(0);
  });

  it('clears the selection with the close button and with a tap on open land', () => {
    const { session, world } = open();
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    tapAt(session, hold.tx + 6.5, hold.ty + 1.5);
    expect(session.selectedBuilding).toBe(0);

    tapUnit(session, settlersOf(world, 0)[0]!);
    act(session, { type: 'deselect' });
    expect(session.selectedUnits.size).toBe(0);
  });

  it('finds the settlers that have nothing to do, one after the other', () => {
    const { session, world } = open();
    const settlers = settlersOf(world, 0);
    const far = addUnit(world, 0, 'settler', 20, 12);
    act(session, { type: 'idle' });
    expect([...session.selectedUnits]).toEqual([settlers[0]!.id]);
    for (let i = 0; i < 4; i += 1) act(session, { type: 'idle' });
    expect([...session.selectedUnits]).toEqual([far.id]);
    expect(session.camera).toMatchObject({ x: 20, y: 12 });
  });

  it('selects the whole army with one button', () => {
    const { session, world } = open();
    act(session, { type: 'army' });
    expect(session.selectedUnits.size).toBe(0);
    const warden = addUnit(world, 0, 'warden', 9, 22);
    const ranger = addUnit(world, 0, 'ranger', 10, 22);
    act(session, { type: 'army' });
    expect([...session.selectedUnits].sort()).toEqual([warden.id, ranger.id].sort());
    expect(buildHud(session)).toMatchObject({ title: '2 units', detail: '1 Spearman, 1 Archer', army: 2 });
  });
});

describe('drawing around units', () => {
  /** Six spearmen in two rows of three, a tile apart, on open land. */
  function squad(): Fixture & { left: Unit[]; right: Unit[] } {
    const fixture = open();
    const place = (x: number, y: number) => addUnit(fixture.world, 0, 'warden', x, y);
    const left = [place(12, 20), place(12, 21), place(12, 22)];
    const right = [place(13, 20), place(13, 21), place(13, 22)];
    return { ...fixture, left, right };
  }
  const ids = (units: Unit[]) => units.map((unit) => unit.id);

  it('sends one half of a group one way and the other half another way', () => {
    const { session, left, right } = squad();
    act(session, { type: 'army' });
    expect(session.selectedUnits.size).toBe(6);

    act(session, { type: 'pencil' });
    expect(buildHud(session).pencil).toBe(true);
    drawLine(session, around(11.5, 19.5, 12.5, 22.5));
    expect([...session.selectedUnits]).toEqual(ids(left));
    // The pencil goes back by itself, so that the next tap sends them and the next drag moves the map.
    expect(buildHud(session)).toMatchObject({ pencil: false, title: '3 Spearmen' });
    tapAt(session, 9, 14);

    act(session, { type: 'pencil' });
    drawLine(session, around(12.5, 19.5, 13.5, 22.5));
    expect([...session.selectedUnits]).toEqual(ids(right));
    tapAt(session, 18, 20);

    for (const unit of left) expect(unit.order).toMatchObject({ kind: 'move', attack: false });
    const goals = (units: Unit[]) => units.map((unit) => (unit.order.kind === 'move' ? unit.order.x : NaN));
    expect(Math.max(...goals(left))).toBeLessThan(11);
    expect(Math.min(...goals(right))).toBeGreaterThan(16);
  });

  it('draws after a long press too, without the pencil', () => {
    const { session, left } = squad();
    drawLine(session, around(11.5, 19.5, 12.5, 22.5));
    expect([...session.selectedUnits]).toEqual(ids(left));
    expect(session.trail).toEqual([]);
  });

  it('takes everybody inside, settlers and fighters, but nobody of the other clan', () => {
    const { session, world, left } = squad();
    const settler = addUnit(world, 0, 'settler', 11, 21);
    addUnit(world, 1, 'warden', 11, 22);
    drawLine(session, around(10.5, 19.5, 12.5, 22.5));
    expect([...session.selectedUnits]).toEqual([...ids(left), settler.id]);
    expect(labels(session)).toEqual(['Build', 'Stop', 'Attack move']);
  });

  it('follows the shape of the line, not the rectangle around it', () => {
    const { session, left, right } = squad();
    // An L: down the left row, and along the bottom of both.
    drawLine(session, [
      [11.5, 19.5],
      [12.5, 19.5],
      [12.5, 21.5],
      [13.5, 21.5],
      [13.5, 22.5],
      [11.5, 22.5],
    ]);
    expect([...session.selectedUnits]).toEqual([...ids(left), right[2]!.id]);
  });

  it('has no hole where the ends of a circle overlap, whichever way it is drawn', () => {
    const { session, left } = squad();
    // Once around and then half of it again: the top one is inside twice.
    const line: Array<[number, number]> = [...around(11.5, 19.5, 12.5, 22.5), [11.5, 19.4], [12.6, 19.4], [12.6, 20.5], [11.4, 20.5]];
    drawLine(session, line);
    expect([...session.selectedUnits]).toEqual(ids(left));
    act(session, { type: 'deselect' });
    drawLine(session, [...line].reverse());
    expect([...session.selectedUnits]).toEqual(ids(left));
  });

  it('shows who is inside while the line is drawn, and selects them when the finger lifts', () => {
    const { session, left } = squad();
    act(session, { type: 'army' });
    act(session, { type: 'pencil' });
    drawLine(session, around(11.5, 19.5, 12.5, 22.5), false);
    expect([...ringed(session)]).toEqual(ids(left));
    expect(session.selectedUnits.size).toBe(6);
    // A second finger comes down to zoom: the line is dropped, and the pencil is still there.
    handleGesture(session, { type: 'draw', phase: 'cancel', x: 0, y: 0 });
    expect(ringed(session)).toBe(session.selectedUnits);
    expect(session).toMatchObject({ trail: [], pencil: true });
    expect(session.selectedUnits.size).toBe(6);
  });

  it('keeps the selection and the pencil when nobody is inside, and says so', () => {
    const { session, left } = squad();
    tapUnit(session, left[0]!);
    act(session, { type: 'pencil' });
    drawLine(session, around(15, 15, 17, 17));
    expect([...session.selectedUnits]).toEqual([left[0]!.id]);
    expect(session.pencil).toBe(true);
    expect(texts(session)).toEqual(['Nobody inside the circle']);
  });

  it('says nothing when a finger only rests on the map', () => {
    const { session } = squad();
    drawLine(session, [[16, 16]]);
    expect(session.toasts).toEqual([]);
  });

  it('puts the pencil back with a second press, a tap on the map, and when a building is picked', () => {
    const { session, world, left } = squad();
    act(session, { type: 'pencil' });
    act(session, { type: 'pencil' });
    expect(session.pencil).toBe(false);

    act(session, { type: 'army' });
    act(session, { type: 'pencil' });
    tapAt(session, 9, 14);
    expect(session.pencil).toBe(false);
    expect(left[0]!.order.kind).toBe('move');

    tapUnit(session, settlersOf(world, 0)[0]!);
    act(session, { type: 'pencil' });
    act(session, { type: 'pick', building: 'hut' });
    expect(session.pencil).toBe(false);
    act(session, { type: 'pencil' });
    expect(session).toMatchObject({ pencil: true, placing: null });
  });
});

describe('orders', () => {
  it('sends a selected settler to gather from the tree it taps', () => {
    const { session, world, cues } = open();
    world.terrain[22 * world.size + 9] = TREE;
    world.amount[22 * world.size + 9] = 60;
    index(world);
    const settler = settlersOf(world, 0)[0]!;
    tapUnit(session, settler);
    tapAt(session, 9.5, 22.5);
    expect(settler.order).toMatchObject({ kind: 'gather', resource: 'wood' });
    expect(session.effects).toHaveLength(1);
    expect(session.effects[0]).toMatchObject({ kind: 'ping', tone: 2 });
    expect(cues).toEqual(['select', 'order']);
    seconds(session, 1);
    expect(buildHud(session).detail).toBe('Bringing in wood');
    expect(session.effects).toHaveLength(0);
  });

  it('sends a settler with a load to the hold it taps, and selects the hold with the next tap', () => {
    const { session, world, cues } = open();
    const bush = 22 * world.size + 9;
    world.terrain[bush] = BERRIES;
    world.amount[bush] = 60;
    index(world);
    const hold = holdOf(world, 0);
    const settler = settlersOf(world, 0)[0]!;
    const food = world.players[0].resources.food;
    tapUnit(session, settler);
    tapAt(session, 9.5, 22.5);
    for (let i = 0; i < 100 && settler.carried < 2; i += 1) advance(session, 1 / TICK_RATE);
    expect(settler.carried).toBe(2);

    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    expect([...session.selectedUnits]).toEqual([settler.id]);
    expect(session.selectedBuilding).toBe(0);
    expect(settler.order).toMatchObject({ kind: 'gather', phase: 'return' });
    expect(cues).toEqual(['select', 'order', 'order']);

    // It is on its way: the player can get at the hold's buttons.
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    expect(session.selectedBuilding).toBe(hold.id);
    for (let i = 0; i < 100 && settler.carried > 0; i += 1) advance(session, 1 / TICK_RATE);
    expect(world.players[0].resources.food).toBe(food + 2);
    // Then it goes back to the berries.
    expect(settler.order).toMatchObject({ kind: 'gather', resource: 'food', tile: bush, phase: 'go' });
  });

  it('selects the hold when the settler that is selected has nothing to bring in', () => {
    const { session, world } = open();
    const hold = holdOf(world, 0);
    const settler = settlersOf(world, 0)[0]!;
    tapUnit(session, settler);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    expect(session.selectedBuilding).toBe(hold.id);
    expect(settler.order.kind).toBe('idle');
  });

  it('sends units to walk to open land, and the settler does not come along to fight', () => {
    const { session, world } = open();
    const settler = settlersOf(world, 0)[0]!;
    const warden = addUnit(world, 0, 'warden', 9, 23);
    tapUnit(session, warden);
    tapAt(session, 12.5, 20.5);
    expect(warden.order).toMatchObject({ kind: 'move', attack: false });
    tapUnit(session, settler);
    tapAt(session, 12.5, 20.5);
    expect(settler.order).toMatchObject({ kind: 'move', attack: false });
  });

  it('attacks an enemy it can see, and cannot find one in the fog', () => {
    const { session, world, cues } = open();
    const warden = addUnit(world, 0, 'warden', 9, 23);
    const near = addUnit(world, 1, 'settler', 11, 21);
    const hidden = addUnit(world, 1, 'settler', 20, 12);
    seconds(session, 0.1);
    tapUnit(session, warden);

    tapUnit(session, near);
    expect(warden.order).toEqual({ kind: 'attack', targetId: near.id });
    expect(cues.at(-1)).toBe('attack');

    tapUnit(session, hidden);
    expect(warden.order).toMatchObject({ kind: 'move', attack: false });
  });

  it('fights on the way when "Attack move" is on, and switches it off again', () => {
    const { session, world } = open();
    const warden = addUnit(world, 0, 'warden', 9, 23);
    seconds(session, 0.1);
    tapUnit(session, warden);
    act(session, { type: 'arm', mode: 'attackMove' });
    expect(buttonOf(session, 'attackMove')?.lit).toBe(true);
    tapAt(session, 12.5, 20.5);
    expect(warden.order).toMatchObject({ kind: 'move', attack: true, hunt: true });
    expect(session.armed).toBe('none');

    // When it is there it searches the land around the flag, which stays up until that is done.
    seconds(session, 6);
    expect(warden.order.kind).toBe('hunt');
    expect(buildHud(session).detail).toBe('Searching for enemies');
    expect(destinations(session)).toHaveLength(1);
    seconds(session, 90);
    expect(warden.order.kind).toBe('idle');
    expect(destinations(session)).toEqual([]);
  });

  it('does not show what stands on land the player has never seen', () => {
    const { session, world } = open();
    const enemyHold = holdOf(world, 1);
    expect(knows(session, enemyHold)).toBe(false);
    const warden = addUnit(world, 0, 'warden', 9, 23);
    tapUnit(session, warden);
    // A tap on the dark where the other hold is: a walk, not an attack.
    tapAt(session, enemyHold.tx + 1.5, enemyHold.ty + 1.5);
    expect(warden.order).toMatchObject({ kind: 'move' });

    // A scout sees it; from then on the player knows it, also when the scout is gone.
    const scout = addUnit(world, 0, 'rider', enemyHold.tx - 3, enemyHold.ty + 5);
    seconds(session, 0.1);
    expect(knows(session, enemyHold)).toBe(true);
    removeUnit(world, scout);
    seconds(session, 0.1);
    expect(knows(session, enemyHold)).toBe(true);
    tapAt(session, enemyHold.tx + 1.5, enemyHold.ty + 1.5);
    expect(warden.order).toEqual({ kind: 'attack', targetId: enemyHold.id });
  });

  it('flags where the selected units are walking to, until they are there', () => {
    const { session, world } = open();
    const [first, second, third] = settlersOf(world, 0);
    act(session, { type: 'pencil' });
    drawLine(session, around(0, 0, 32, 32));
    expect(session.selectedUnits.size).toBe(4);
    expect(destinations(session)).toEqual([]);

    // One flag for the whole group, at the tap.
    tapAt(session, 12.5, 20.5);
    expect(destinations(session)).toHaveLength(1);
    expect(destinations(session)[0]!.x).toBeCloseTo(12.5);
    expect(destinations(session)[0]!.y).toBeCloseTo(20.5);

    // It goes with the selection, and comes back with it.
    act(session, { type: 'deselect' });
    expect(destinations(session)).toEqual([]);
    tapUnit(session, first!);
    expect(destinations(session)).toHaveLength(1);

    // Units sent to different places have a flag each.
    tapAt(session, 9.5, 18.5);
    session.selectedUnits = new Set([first!.id, second!.id, third!.id]);
    expect(destinations(session)).toHaveLength(2);

    seconds(session, 20);
    expect(first!.order.kind).toBe('idle');
    expect(destinations(session)).toEqual([]);
  });

  it('sends units that are still walking somewhere else, also with a slow tap', () => {
    const { session, world } = open();
    const settler = settlersOf(world, 0)[0]!;
    tapUnit(session, settler);
    tapAt(session, 14.5, 20.5);
    seconds(session, 0.3);
    expect(settler.order.kind).toBe('move');

    drawLine(session, [[9.5, 18.5]]);
    expect([...session.selectedUnits]).toEqual([settler.id]);
    expect(destinations(session)).toEqual([{ x: expect.closeTo(9.5, 5), y: expect.closeTo(18.5, 5) }]);
    seconds(session, 20);
    expect(settler.x).toBeCloseTo(9.5);
    expect(settler.y).toBeCloseTo(18.5);
  });

  it('stops the selected units', () => {
    const { session, world } = open();
    const settler = settlersOf(world, 0)[0]!;
    tapUnit(session, settler);
    tapAt(session, 14.5, 20.5);
    act(session, { type: 'stop' });
    expect(settler.order).toEqual({ kind: 'idle' });
  });

  it('gives no orders through the minimap: a touch there moves the view', () => {
    const { session, world } = open();
    const settler = settlersOf(world, 0)[0]!;
    tapUnit(session, settler);
    handleGesture(session, { type: 'down', x: MINIMAP.x + 75, y: MINIMAP.y + 25 });
    handleGesture(session, { type: 'tap', x: MINIMAP.x + 75, y: MINIMAP.y + 25 });
    expect(session.camera).toMatchObject({ x: 24, y: 8 });
    expect(settler.order).toEqual({ kind: 'idle' });
    handleGesture(session, { type: 'drag', x: MINIMAP.x + 50, y: MINIMAP.y + 50, dx: -25, dy: 25 });
    expect(session.camera).toMatchObject({ x: 16, y: 16 });
  });

  it('pans with one finger and zooms with two', () => {
    const { session } = open();
    const before = { ...session.camera };
    handleGesture(session, { type: 'down', x: 400, y: 200 });
    handleGesture(session, { type: 'drag', x: 340, y: 200, dx: -60, dy: 0 });
    // The land under the finger goes along with it: the view goes the other way, to the right of the screen.
    expect(session.camera.x).toBeCloseTo(before.x + 30 / before.zoom);
    expect(session.camera.y).toBeCloseTo(before.y - 30 / before.zoom);
    handleGesture(session, { type: 'pinch', x: 400, y: 200, dx: 0, dy: 0, scale: 1.2 });
    expect(session.camera.zoom).toBeCloseTo(before.zoom * 1.2);
  });
});

describe('buildings', () => {
  it('trains from the selected hold, shows the queue and lets the player take an item out', () => {
    const { session, world, cues } = open();
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    act(session, { type: 'train', unit: 'settler' });
    act(session, { type: 'train', unit: 'settler' });
    expect(world.players[0].resources.food).toBe(100);
    seconds(session, 6);
    const hud = buildHud(session);
    expect(hud.queue.map((entry) => entry.label)).toEqual(['Settler', 'Settler']);
    expect(hud.queue[0]!.progress).toBeCloseTo(0.5, 1);
    expect(hud.queue[1]!.progress).toBe(0);

    act(session, { type: 'unqueue', index: 1 });
    expect(world.players[0].resources.food).toBe(150);
    seconds(session, 7);
    expect(settlersOf(world, 0)).toHaveLength(5);
    expect(cues).toContain('ready');
  });

  it('says why when something cannot be paid for', () => {
    const { session, world, cues } = open();
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    world.players[0].resources.food = 20;
    expect(buttonOf(session, 'settler')).toMatchObject({ dim: true, cost: [{ resource: 'food', amount: 50, short: true }] });
    act(session, { type: 'train', unit: 'settler' });
    expect(texts(session)).toEqual(['Not enough food']);
    expect(cues.at(-1)).toBe('deny');
    expect(hold.queue).toHaveLength(0);
  });

  it('warns when there is no room for the unit it trains', () => {
    const { session, world } = open();
    const hold = holdOf(world, 0);
    world.players[0].resources.food = 1000;
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    act(session, { type: 'train', unit: 'settler' });
    act(session, { type: 'train', unit: 'settler' });
    expect(texts(session)).toEqual([]);
    act(session, { type: 'train', unit: 'settler' });
    expect(texts(session)).toEqual(['No room yet. Build huts.']);
  });

  it('reaches the next era from the hold', () => {
    const { session, world, cues } = open();
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    act(session, { type: 'advance' });
    expect(texts(session)).toEqual(['Not enough food']);
    world.players[0].resources.food = 300;
    expect(buttonOf(session, 'advance')).toMatchObject({ label: 'Hearth Era', dim: false });
    act(session, { type: 'advance' });
    expect(buttonOf(session, 'advance')).toMatchObject({ note: 'In progress', dim: true });
    expect(buildHud(session).queue[0]!.label).toBe('Hearth Era');
    seconds(session, 31);
    expect(buildHud(session).era).toBe('Hearth Era');
    expect(texts(session)).toContain('Your clan has reached the Hearth Era');
    expect(cues).toContain('era');
    expect(buttonOf(session, 'advance')).toMatchObject({ label: 'Forge Era' });
  });

  it('sets the rally point with the next tap', () => {
    const { session, world } = open();
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    act(session, { type: 'arm', mode: 'rally' });
    expect(buttonOf(session, 'rally')?.lit).toBe(true);
    tapAt(session, 12.25, 22.75);
    expect(hold).toMatchObject({ rallyX: 12.25, rallyY: 22.75 });
    expect(session.armed).toBe('none');
    expect(session.selectedBuilding).toBe(hold.id);
  });

  it('takes a building down only after a second press', () => {
    const { session, world } = open();
    const hut = addBuilding(world, 0, 'hut', 10, 20, true);
    tapAt(session, 11, 21);
    act(session, { type: 'demolish' });
    expect(world.buildingsById.has(hut.id)).toBe(true);
    expect(texts(session)).toEqual(['Press again to take it down']);
    // Too late: the second press has to come soon after the first.
    seconds(session, 4);
    act(session, { type: 'demolish' });
    expect(world.buildingsById.has(hut.id)).toBe(true);
    act(session, { type: 'demolish' });
    expect(world.buildingsById.has(hut.id)).toBe(false);
    expect(session.selectedBuilding).toBe(0);
  });

  it('asks again when the player went to another building in between', () => {
    const { session, world } = open();
    const first = addBuilding(world, 0, 'hut', 10, 20, true);
    const second = addBuilding(world, 0, 'hut', 13, 20, true);
    tapAt(session, 11, 21);
    act(session, { type: 'demolish' });
    tapAt(session, 14, 21);
    act(session, { type: 'demolish' });
    expect(world.buildingsById.has(first.id)).toBe(true);
    expect(world.buildingsById.has(second.id)).toBe(true);
  });

  it('shows the second step of an upgrade when the first one is done', () => {
    const { session, world } = open();
    world.players[0].era = 2;
    addBuilding(world, 0, 'smithy', 10, 20, true);
    tapAt(session, 11, 21);
    expect(labels(session)).toEqual(['Tempered Blades', 'Fletching', 'Hide Plating', 'Demolish']);
    world.players[0].techs.push('blades1');
    expect(labels(session)).toEqual(['Folded Blades', 'Fletching', 'Hide Plating', 'Demolish']);
  });

  it('says what an upgrade does when its research starts', () => {
    const { session, world } = open();
    world.players[0].resources = { food: 500, wood: 500, ore: 500 };
    addBuilding(world, 0, 'storehouse', 10, 20, true);
    tapAt(session, 11, 21);
    expect(buttonOf(session, 'axes')).toMatchObject({ note: 'Hearth Era', dim: true });
    act(session, { type: 'research', tech: 'axes' });
    expect(texts(session)).toEqual(['Needs the Hearth Era']);
    act(session, { type: 'research', tech: 'baskets' });
    expect(texts(session)).toContain('Woven Baskets: Settlers carry 15, not 10.');
    expect(buttonOf(session, 'baskets')).toMatchObject({ note: 'In progress', dim: true });
  });
});

describe('the hint for a new player', () => {
  const HINT = 'Press and hold a button to learn more';

  it('shows as soon as there is a button to learn about, and not before', () => {
    const { world, session } = open();
    session.teachHold = true;
    expect(buildHud(session).hint).toBe('');
    // "Build" and "Stop" say it all.
    tapUnit(session, settlersOf(world, 0)[0]!);
    expect(buildHud(session).hint).toBe('');
    act(session, { type: 'menu', menu: 'build' });
    expect(buildHud(session).hint).toBe(HINT);
    act(session, { type: 'pick', building: 'hut' });
    expect(buildHud(session).hint).toBe('');
    act(session, { type: 'deselect' });
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    expect(buildHud(session).hint).toBe(HINT);
  });

  it('does not say the same thing twice in the build menu', () => {
    const { world, session } = open();
    tapUnit(session, settlersOf(world, 0)[0]!);
    act(session, { type: 'menu', menu: 'build' });
    expect(buildHud(session)).toMatchObject({ hint: '', detail: 'Press and hold a building to learn more.' });
    session.teachHold = true;
    expect(buildHud(session)).toMatchObject({ hint: HINT, detail: 'Nothing to do' });
  });

  it('goes away when the player has held a button down', () => {
    const { world, session } = open();
    session.teachHold = true;
    const hold = holdOf(world, 0);
    tapAt(session, hold.tx + 1.5, hold.ty + 1.5);
    act(session, { type: 'read' });
    expect(session.teachHold).toBe(false);
    expect(buildHud(session).hint).toBe('');
  });
});

describe('placing a building', () => {
  function withSettler(): Fixture & { settler: Unit } {
    const fixture = open();
    const settler = settlersOf(fixture.world, 0)[0]!;
    tapUnit(fixture.session, settler);
    act(fixture.session, { type: 'menu', menu: 'build' });
    return { ...fixture, settler };
  }

  it('lists the buildings, with those of later eras dimmed', () => {
    const { session } = withSettler();
    expect(labels(session)).toEqual(['Hut', 'Field', 'Storehouse', 'Barracks', 'Watchtower', 'Smithy', 'Market', 'Mine', 'Stable', 'Siege Workshop', 'Back']);
    expect(buttonOf(session, 'hut')).toMatchObject({ dim: false, note: '', cost: [{ resource: 'wood', amount: 40, short: false }] });
    expect(buttonOf(session, 'watchtower')).toMatchObject({ dim: true, note: 'Hearth Era', cost: [] });
    expect(buttonOf(session, 'siegeWorks')).toMatchObject({ dim: true, note: 'Beacon Era' });
    act(session, { type: 'menu', menu: 'main' });
    expect(labels(session)).toEqual(['Build', 'Stop']);
  });

  it('says what each building is for, also when it needs a later era', () => {
    const { session } = withSettler();
    expect(buttonOf(session, 'musterYard')).toMatchObject({ purpose: 'trains fighters', note: '' });
    expect(buttonOf(session, 'siegeWorks')).toMatchObject({ purpose: 'builds cannons', note: 'Beacon Era' });
    const silent = buildHud(session).buttons.filter((button) => button.purpose === '');
    expect(silent.map((button) => button.key)).toEqual(['back']);
  });

  it('puts the building where the player taps, and the settler builds it', () => {
    const { session, world, settler, cues } = withSettler();
    act(session, { type: 'pick', building: 'hut' });
    expect(session.placing).toMatchObject({ type: 'hut' });
    expect(placementFits(session)).toBe(true);
    expect(buildHud(session)).toMatchObject({ title: 'Hut', detail: BUILDINGS.hut.blurb });
    expect(labels(session)).toEqual(['Place', 'Cancel']);

    tapAt(session, 10.5, 21.5);
    expect(session.placing).toMatchObject({ tx: 10, ty: 21 });
    act(session, { type: 'place' });
    expect(session.placing).toBeNull();
    const hut = world.buildings.find((building) => building.type === 'hut')!;
    expect(hut).toMatchObject({ owner: 0, tx: 10, ty: 21, progress: 0 });
    expect(world.players[0].resources.wood).toBe(160);
    expect(settler.order).toEqual({ kind: 'build', buildingId: hut.id });
    expect(cues.at(-1)).toBe('place');
    expect(labels(session)).toEqual(['Build', 'Stop']);

    seconds(session, BUILDINGS.hut.buildSeconds + 6);
    expect(hut.progress).toBe(1);
    expect(texts(session)).toContain('Hut complete');
    expect(buildHud(session).popCap).toBe(11);
  });

  it('centers a large building on the tapped tile and keeps it on the map', () => {
    const { session } = withSettler();
    act(session, { type: 'pick', building: 'musterYard' });
    tapAt(session, 10.5, 21.5);
    expect(session.placing).toMatchObject({ tx: 9, ty: 20 });
    tapAt(session, 0.2, 31.8);
    expect(session.placing).toMatchObject({ tx: 0, ty: 29 });
  });

  it('moves the building with a drag that starts on it, and the map with any other drag', () => {
    const { session } = withSettler();
    act(session, { type: 'pick', building: 'hut' });
    tapAt(session, 10.5, 21.5);
    const zoom = session.camera.zoom;
    const grab = toScreen(session.camera, WIDTH, HEIGHT, 10.5, 21.5);
    const drop = toScreen(session.camera, WIDTH, HEIGHT, 13.5, 19.5);
    handleGesture(session, { type: 'down', x: grab.x, y: grab.y });
    handleGesture(session, { type: 'drag', x: drop.x, y: drop.y, dx: drop.x - grab.x, dy: drop.y - grab.y });
    expect(session.placing).toMatchObject({ tx: 13, ty: 19 });

    // Its picture stands over its ground: a finger on the roof holds it as well.
    const roof = toScreen(session.camera, WIDTH, HEIGHT, 14, 20);
    handleGesture(session, { type: 'down', x: roof.x, y: roof.y - zoom });
    handleGesture(session, { type: 'drag', x: roof.x + 2 * zoom, y: roof.y - zoom, dx: 2 * zoom, dy: 0 });
    expect(session.placing).toMatchObject({ tx: 14, ty: 18 });

    const camera = { ...session.camera };
    const away = toScreen(session.camera, WIDTH, HEIGHT, 5, 18);
    handleGesture(session, { type: 'down', x: away.x, y: away.y });
    handleGesture(session, { type: 'drag', x: away.x + zoom, y: away.y, dx: zoom, dy: 0 });
    expect(session.placing).toMatchObject({ tx: 14, ty: 18 });
    expect(session.camera.x).toBeCloseTo(camera.x - 0.5);
    expect(session.camera.y).toBeCloseTo(camera.y + 0.5);
  });

  it('refuses a place that is taken, and one the player has never seen', () => {
    const { session, world, cues } = withSettler();
    const hold = holdOf(world, 0);
    act(session, { type: 'pick', building: 'hut' });
    tapAt(session, hold.tx + 0.5, hold.ty + 0.5);
    expect(placementFits(session)).toBe(false);
    act(session, { type: 'place' });
    expect(texts(session)).toEqual(['Cannot build there']);
    expect(cues.at(-1)).toBe('deny');
    expect(session.placing).not.toBeNull();

    tapAt(session, 16.5, 14.5);
    expect(session.vision.explored[14 * world.size + 16]).toBe(0);
    expect(placementFits(session)).toBe(false);
    expect(world.buildings).toHaveLength(2);
    expect(world.players[0].resources.wood).toBe(200);
  });

  it('does not start with what the clan cannot pay for or has not reached', () => {
    const { session, world } = withSettler();
    act(session, { type: 'pick', building: 'smithy' });
    expect(session.placing).toBeNull();
    expect(texts(session)).toEqual(['Needs the Hearth Era']);
    world.players[0].resources.wood = 10;
    act(session, { type: 'pick', building: 'hut' });
    expect(session.placing).toBeNull();
    expect(texts(session)).toContain('Not enough wood');
  });

  it('gives it up with "Cancel"', () => {
    const { session, world } = withSettler();
    act(session, { type: 'pick', building: 'hut' });
    act(session, { type: 'cancelPlace' });
    expect(session.placing).toBeNull();
    expect(world.players[0].resources.wood).toBe(200);
    expect(labels(session)).toContain('Hut');
  });

  it('sends a settler to finish a building site it taps, and selects a finished building', () => {
    const { session, world, settler } = withSettler();
    const site = addBuilding(world, 0, 'hut', 10, 20, false);
    const done = addBuilding(world, 0, 'hut', 13, 20, true);
    act(session, { type: 'menu', menu: 'main' });
    tapAt(session, 11, 21);
    expect(settler.order).toEqual({ kind: 'build', buildingId: site.id });
    expect(session.selectedUnits.size).toBe(1);
    tapAt(session, 14, 21);
    expect(session.selectedBuilding).toBe(done.id);
    expect(buildHud(session).title).toBe('Hut');
  });
});

describe('time', () => {
  it('advances the match ten times a second', () => {
    const { session, world } = open();
    for (let frame = 0; frame < 60; frame += 1) advance(session, 1 / 60);
    expect(world.tick).toBeGreaterThanOrEqual(9);
    expect(world.tick).toBeLessThanOrEqual(10);
    expect(session.blend).toBeGreaterThanOrEqual(0);
    expect(session.blend).toBeLessThanOrEqual(1);
    expect(buildHud(session).clock).toBe('0:00');
  });

  it('does not race to catch up after a stall', () => {
    const { session, world } = open();
    advance(session, 5);
    expect(world.tick).toBeLessThanOrEqual(3);
    advance(session, 1 / 60);
    expect(world.tick).toBeLessThanOrEqual(4);
  });

  it('lets messages go away', () => {
    const { session, world } = open();
    world.players[0].resources.food = 0;
    tapAt(session, holdOf(world, 0).tx + 1.5, holdOf(world, 0).ty + 1.5);
    act(session, { type: 'train', unit: 'settler' });
    expect(session.toasts).toHaveLength(1);
    seconds(session, 4);
    expect(session.toasts).toHaveLength(0);
  });

  it('warns of an attack that is out of view, and shows where it is', () => {
    const { session, world, cues } = open();
    const hut = addBuilding(world, 0, 'hut', 18, 10, true);
    addUnit(world, 1, 'warden', 17.5, 11);
    seconds(session, 3);
    expect(hut.hp).toBeLessThan(BUILDINGS.hut.hp);
    expect(texts(session)).toContain('Your clan is under attack');
    expect(cues).toContain('alarm');
    expect(session.alarm).not.toBeNull();
    const toast = session.toasts.find((entry) => entry.at)!;
    act(session, { type: 'look', x: toast.at!.x, y: toast.at!.y });
    expect(Math.hypot(session.camera.x - 19, session.camera.y - 11)).toBeLessThan(2);
  });

  it('ends the match when a hold falls: the map opens up and the buttons go', () => {
    const { session, world, cues } = open();
    tapUnit(session, settlersOf(world, 0)[0]!);
    holdOf(world, 1).hp = 0;
    seconds(session, 0.2);
    expect(world.winner).toBe(0);
    expect(cues).toContain('win');
    expect(session.vision.visible.every((value) => value === 1)).toBe(true);
    expect(buildHud(session).buttons).toEqual([]);
    const tick = world.tick;
    seconds(session, 1);
    expect(world.tick).toBe(tick);
    // Nothing more can be ordered.
    const warden = addUnit(world, 0, 'warden', 9, 23);
    tapUnit(session, warden);
    expect(session.selectedUnits.has(warden.id)).toBe(false);
  });

  it('reports a lost match', () => {
    const { session, world, cues } = open();
    holdOf(world, 0).hp = 0;
    seconds(session, 0.2);
    expect(world.winner).toBe(1);
    expect(cues).toContain('lose');
  });

  it('remembers enemy buildings on explored land after loading', () => {
    const world = flatWorld();
    const explored = new Uint8Array(world.size * world.size).fill(1);
    const session = createSession(world, explored, () => {});
    expect(knows(session, holdOf(world, 1))).toBe(true);
    expect(UNITS.settler.sight).toBeGreaterThan(0);
  });
});
