import { describe, expect, it } from 'vitest';
import { DOWN, MAX_ZOOM, MIN_ZOOM, clampCamera, panBy, toScreen, toWorld, zoomAt, type Camera } from '../src/draw/camera';

const WIDTH = 800;
const HEIGHT = 400;
const camera = (): Camera => ({ x: 30, y: 20, zoom: 32 });

describe('the camera', () => {
  it('puts the tile it looks at in the middle of the screen', () => {
    expect(toScreen(camera(), WIDTH, HEIGHT, 30, 20)).toEqual({ x: 400, y: 200 });
    expect(toWorld(camera(), WIDTH, HEIGHT, 400, 200)).toEqual({ x: 30, y: 20 });
  });

  it('turns map positions into screen positions and back', () => {
    const view = camera();
    const screen = toScreen(view, WIDTH, HEIGHT, 33.25, 17.5);
    expect(screen).toEqual({ x: 584, y: expect.closeTo(200 + 24 * DOWN) });
    expect(toWorld(view, WIDTH, HEIGHT, screen.x, screen.y)).toEqual({ x: expect.closeTo(33.25), y: expect.closeTo(17.5) });
  });

  it('looks at the map from the south-east: a tile is a diamond that is wider than high', () => {
    const view = camera();
    // East is down the screen to the right, south is down to the left.
    expect(toScreen(view, WIDTH, HEIGHT, 31, 20)).toEqual({ x: 432, y: expect.closeTo(200 + 32 * DOWN) });
    expect(toScreen(view, WIDTH, HEIGHT, 30, 21)).toEqual({ x: 368, y: expect.closeTo(200 + 32 * DOWN) });
    expect(toScreen(view, WIDTH, HEIGHT, 31, 21)).toEqual({ x: 400, y: expect.closeTo(200 + 64 * DOWN) });
    expect(DOWN).toBeGreaterThan(0);
    expect(DOWN).toBeLessThan(1);
  });

  it('keeps the map under the finger during a drag', () => {
    const view = camera();
    const before = toWorld(view, WIDTH, HEIGHT, 100, 100);
    panBy(view, 64, -32, 64);
    const after = toWorld(view, WIDTH, HEIGHT, 164, 68);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('keeps the map under the fingers during a pinch', () => {
    const view = camera();
    const before = toWorld(view, WIDTH, HEIGHT, 600, 300);
    zoomAt(view, WIDTH, HEIGHT, 600, 300, 1.5, 64);
    expect(view.zoom).toBe(48);
    const after = toWorld(view, WIDTH, HEIGHT, 600, 300);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('does not zoom further in or out than its limits', () => {
    const view = camera();
    zoomAt(view, WIDTH, HEIGHT, 400, 200, 100, 64);
    expect(view.zoom).toBe(MAX_ZOOM);
    zoomAt(view, WIDTH, HEIGHT, 400, 200, 0.0001, 64);
    expect(view.zoom).toBe(MIN_ZOOM);
  });

  it('never looks past the edge of the map', () => {
    const view = camera();
    panBy(view, 100000, 100000, 64);
    expect(view).toMatchObject({ x: 0, y: 0 });
    panBy(view, -100000, -100000, 64);
    expect(view).toMatchObject({ x: 64, y: 64 });
    const wild: Camera = { x: -5, y: 900, zoom: 1 };
    clampCamera(wild, 64);
    expect(wild).toEqual({ x: 0, y: 64, zoom: MIN_ZOOM });
  });
});
