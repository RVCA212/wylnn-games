/** Keys in place of thumbs: they put fingers on the game's own stick and buttons, so that nothing in the game knows about keys. */
import { createPads, placePads, type ButtonName } from '../../src/ui/pads';
import { insets } from './host';

const WAYS: Record<string, readonly [number, number]> = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] };
const KEYS: Record<string, ButtonName> = { j: 'swipe', ' ': 'swipe', k: 'slam', l: 'grab', ';': 'charge', Shift: 'charge', r: 'roar' };

/** The stick is at the right, by the settings of the game. */
const swapped = (): boolean => (JSON.parse(localStorage.getItem('gorilla:profile') ?? '{}') as { swapped?: boolean }).swapped === true;

export function installKeys(): void {
  const down = new Set<string>();
  const fingers = new Map<number, Touch>();
  const pads = createPads();
  const send = (type: 'touchstart' | 'touchmove' | 'touchend', id: number, x: number, y: number): void => {
    const target = document.querySelector('[data-testid="clearing"]');
    if (!target) return;
    const touch = new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y });
    if (type === 'touchend') fingers.delete(id);
    else fingers.set(id, touch);
    const touches = [...fingers.values()];
    target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: [touch] }));
  };
  const stick = (): void => {
    let [x, y] = [0, 0];
    for (const key of down) {
      const way = WAYS[key];
      if (way) [x, y] = [x + way[0], y + way[1]];
    }
    const far = Math.hypot(x, y);
    const on = fingers.has(1);
    if (!far) return on ? send('touchend', 1, pads.restX, pads.restY) : undefined;
    if (!on) send('touchstart', 1, pads.restX, pads.restY);
    send('touchmove', 1, pads.restX + (x / far) * pads.reach, pads.restY + (y / far) * pads.reach);
  };
  const press = (event: KeyboardEvent, on: boolean): void => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (event.repeat || down.has(key) === on) return;
    if (on) down.add(key);
    else down.delete(key);
    placePads(pads, innerWidth, innerHeight, insets, swapped());
    if (WAYS[key]) stick();
    const name = KEYS[key];
    if (!name) return;
    event.preventDefault();
    const { x, y } = pads.buttons[name];
    send(on ? 'touchstart' : 'touchend', 10 + key.charCodeAt(0), x, y);
  };
  addEventListener('keydown', (event) => press(event, true));
  addEventListener('keyup', (event) => press(event, false));
  // The mouse turns the picture while its right button is down.
  addEventListener('pointerdown', (event) => event.pointerType === 'mouse' && event.button === 2 && send('touchstart', 2, innerWidth * 0.62, innerHeight * 0.2));
  addEventListener('pointermove', (event) => {
    const finger = fingers.get(2);
    if (finger) send('touchmove', 2, finger.clientX + event.movementX, finger.clientY);
  });
  addEventListener('pointerup', (event) => event.button === 2 && fingers.has(2) && send('touchend', 2, 0, 0));
}
