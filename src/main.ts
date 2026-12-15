import './style.css';
import { Game } from './core/Game';
import { Physics } from './physics/Physics';

async function boot(): Promise<void> {
  const container = document.querySelector<HTMLDivElement>('#app');

  if (!container) {
    throw new Error('Missing #app container in index.html');
  }

  const physics = await Physics.create();
  const game = new Game(container, physics);
  game.start();

  import.meta.hot?.dispose(() => {
    game.dispose();
  });
}

void boot();
