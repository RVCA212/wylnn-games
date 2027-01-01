/** The whole game as a page of its own, without what is only there for work on it: `npm run browser out/` writes it. */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { installHost, setPaused } from './host';
import { installKeys } from './keys';

installHost((component) => createRoot(document.getElementById('root')!).render(createElement(component)));
installKeys();
/** In the app a button opens its own menu, and behind that the game shows another one. Here there is only the second. */
const pause = (): void => {
  setPaused(true);
  setPaused(false);
};
document.getElementById('pause')!.addEventListener('click', pause);
addEventListener('keydown', (event) => {
  if (event.key === 'p' || event.key === 'Escape') pause();
});
document.addEventListener('visibilitychange', () => setPaused(document.hidden));
addEventListener('contextmenu', (event) => event.preventDefault());

// Only now, because the SDK asks for its host as soon as the game registers itself.
void import('../../src/index');
