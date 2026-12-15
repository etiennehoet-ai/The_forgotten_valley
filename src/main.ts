import './style.css';
import { Game } from './core/Game';

const container = document.querySelector<HTMLDivElement>('#app');

if (!container) {
  throw new Error('Missing #app container in index.html');
}

const game = new Game(container);
game.start();

import.meta.hot?.dispose(() => {
  game.dispose();
});
