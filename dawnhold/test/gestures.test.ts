import { describe, expect, it } from 'vitest';
import { LONG_PRESS, SLOP, createRecognizer, type Gesture, type Touch } from '../src/ui/gestures';

const finger = (x: number, y: number, id = 1): Touch => ({ id, x, y });
const types = (gestures: Gesture[]) => gestures.map((gesture) => (gesture.type === 'draw' ? `draw:${gesture.phase}` : gesture.type));

describe('one finger', () => {
  it('reads a short press as a tap where the finger came down', () => {
    const recognizer = createRecognizer();
    expect(recognizer.touches([finger(100, 50)], 0)).toEqual([{ type: 'down', x: 100, y: 50 }]);
    // A finger never holds perfectly still.
    expect(recognizer.touches([finger(100 + SLOP - 1, 50)], 0.05)).toEqual([]);
    expect(recognizer.touches([], 0.1)).toEqual([{ type: 'tap', x: 100, y: 50 }]);
  });

  it('reads a press that moves as a drag, and its end is not a tap', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(100, 50)], 0);
    expect(recognizer.touches([finger(100 + SLOP + 5, 50)], 0.05)).toEqual([{ type: 'drag', x: 115, y: 50, dx: 15, dy: 0 }]);
    expect(recognizer.touches([finger(125, 60)], 0.1)).toEqual([{ type: 'drag', x: 125, y: 60, dx: 10, dy: 10 }]);
    expect(recognizer.touches([finger(125, 60)], 0.12)).toEqual([]);
    expect(recognizer.touches([], 0.2)).toEqual([]);
  });

  it('adds up to the whole way the finger went', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(0, 0)], 0);
    let dx = 0;
    for (let step = 1; step <= 20; step += 1) {
      for (const gesture of recognizer.touches([finger(step * 7, 0)], step * 0.01)) {
        if (gesture.type === 'drag') dx += gesture.dx;
      }
    }
    expect(dx).toBe(140);
  });

  it('draws a line after a long press, and ends it when the finger lifts', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(40, 40)], 0);
    expect(recognizer.tick(LONG_PRESS - 0.05)).toEqual([]);
    expect(recognizer.tick(LONG_PRESS + 0.01)).toEqual([{ type: 'draw', phase: 'start', x: 40, y: 40 }]);
    expect(recognizer.tick(LONG_PRESS + 0.05)).toEqual([]);
    expect(recognizer.touches([finger(90, 120)], 0.5)).toEqual([{ type: 'draw', phase: 'move', x: 90, y: 120 }]);
    expect(recognizer.touches([], 0.6)).toEqual([{ type: 'draw', phase: 'end', x: 90, y: 120 }]);
  });

  it('reads a long press that lifts without having moved as a tap', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(40, 40)], 0);
    expect(types(recognizer.tick(LONG_PRESS))).toEqual(['draw:start']);
    recognizer.touches([finger(40 + SLOP - 1, 40)], 0.4);
    expect(recognizer.touches([], 0.6)).toEqual([
      { type: 'draw', phase: 'cancel', x: 40 + SLOP - 1, y: 40 },
      { type: 'tap', x: 40, y: 40 },
    ]);
  });

  it('draws at once with the pencil, from where the finger came down', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(40, 40)], 0, true);
    expect(recognizer.touches([finger(40 + SLOP - 1, 40)], 0.02, true)).toEqual([]);
    expect(recognizer.touches([finger(60, 40)], 0.05, true)).toEqual([
      { type: 'draw', phase: 'start', x: 40, y: 40 },
      { type: 'draw', phase: 'move', x: 60, y: 40 },
    ]);
    expect(recognizer.tick(LONG_PRESS + 0.1)).toEqual([]);
    expect(recognizer.touches([finger(60, 90)], 0.5, true)).toEqual([{ type: 'draw', phase: 'move', x: 60, y: 90 }]);
    expect(recognizer.touches([], 0.6, true)).toEqual([{ type: 'draw', phase: 'end', x: 60, y: 90 }]);
  });

  it('still reads a short press with the pencil as a tap', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(40, 40)], 0, true);
    expect(recognizer.touches([], 0.1, true)).toEqual([{ type: 'tap', x: 40, y: 40 }]);
  });

  it('does not draw when the finger moved before the press was long', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(40, 40)], 0);
    recognizer.touches([finger(80, 40)], 0.1);
    expect(recognizer.tick(LONG_PRESS + 0.1)).toEqual([]);
  });

  it('drops what was going on, without a tap, when the touch is taken away', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(40, 40)], 0);
    expect(recognizer.cancel()).toEqual([]);
    expect(recognizer.touches([], 0.1)).toEqual([]);

    recognizer.touches([finger(40, 40)], 1);
    recognizer.tick(1 + LONG_PRESS);
    expect(types(recognizer.cancel())).toEqual(['draw:cancel']);
  });
});

describe('two fingers', () => {
  it('reads fingers that move apart as a pinch that zooms in', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(100, 100)], 0);
    expect(recognizer.touches([finger(100, 100), finger(200, 100, 2)], 0.05)).toEqual([]);
    expect(recognizer.touches([finger(50, 100), finger(250, 100, 2)], 0.1)).toEqual([{ type: 'pinch', x: 150, y: 100, dx: 0, dy: 0, scale: 2 }]);
  });

  it('pans with the middle of the two fingers', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(100, 100), finger(200, 100, 2)], 0);
    expect(recognizer.touches([finger(110, 130), finger(210, 130, 2)], 0.05)).toEqual([{ type: 'pinch', x: 160, y: 130, dx: 10, dy: 30, scale: 1 }]);
  });

  it('goes on as a drag when one finger lifts, without a jump and without a tap', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(100, 100)], 0);
    recognizer.touches([finger(100, 100), finger(300, 100, 2)], 0.05);
    // The first finger lifts: the one that is left is far from the middle of the two.
    expect(recognizer.touches([finger(300, 100, 2)], 0.1)).toEqual([]);
    expect(recognizer.touches([finger(310, 100, 2)], 0.15)).toEqual([{ type: 'drag', x: 310, y: 100, dx: 10, dy: 0 }]);
    expect(recognizer.touches([], 0.2)).toEqual([]);
  });

  it('gives up a line when a second finger comes down', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(40, 40)], 0);
    recognizer.tick(LONG_PRESS);
    expect(types(recognizer.touches([finger(40, 40), finger(140, 40, 2)], 0.5))).toEqual(['draw:cancel']);
  });

  it('does not zoom to nothing when both fingers are on one spot', () => {
    const recognizer = createRecognizer();
    recognizer.touches([finger(100, 100), finger(100, 100, 2)], 0);
    const [gesture] = recognizer.touches([finger(100, 100), finger(160, 100, 2)], 0.05);
    expect(gesture).toMatchObject({ type: 'pinch', scale: 1 });
  });
});
