import './style.css';
import { Game } from './core/Game';
import { Physics } from './physics/Physics';
import { loadWorldModels } from './world/modelAssets';

async function boot(): Promise<void> {
  const container = document.querySelector<HTMLDivElement>('#app');

  if (!container) {
    throw new Error('Missing #app container in index.html');
  }

  const [physics, models] = await Promise.all([Physics.create(), loadWorldModels()]);
  const game = new Game(container, physics, models);
  game.start();

  import.meta.hot?.dispose(() => {
    game.dispose();
  });
}

void boot();
