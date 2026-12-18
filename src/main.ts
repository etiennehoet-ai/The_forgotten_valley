import './style.css';
import { Game } from './core/Game';
import { Physics } from './physics/Physics';
import { loadWorldModels } from './world/modelAssets';

declare global {
  interface Window {
    /** Game instance for the dev tools (tools/shot.mjs, tools/fps.mjs). Development only. */
    __game?: Game;
  }
}

async function boot(): Promise<void> {
  const container = document.querySelector<HTMLDivElement>('#app');

  if (!container) {
    throw new Error('Missing #app container in index.html');
  }

  const [physics, models] = await Promise.all([Physics.create(), loadWorldModels()]);
  const game = new Game(container, physics, models);
  // Dev tools hook; removed from production builds by the bundler.
  if (import.meta.env.DEV) {
    window.__game = game;
  }
  game.start();

  import.meta.hot?.dispose(() => {
    game.dispose();
  });
}

void boot();
