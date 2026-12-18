import { sleep } from './cdp.mjs';

export const DEFAULT_URL = 'http://127.0.0.1:5173/';

/** Order of the T key cycle in terrainMaterial.ts. */
export const TERRAIN_CYCLE = ['old', 'zone', 'new'];

/** Opens the game page, waits for the terrain material, then starts the exploration. */
export async function openGame(session, url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    throw new Error(`Dev server not reachable at ${url}. Start it with "npm run dev". (${error.message})`);
  }

  await session.send('Page.navigate', { url });
  const deadline = Date.now() + 45000;
  let ready = false;
  while (Date.now() < deadline) {
    ready = await session.evaluate('Boolean(window.__game)').catch(() => false);
    if (ready) break;
    await sleep(300);
  }
  if (!ready) {
    throw new Error('window.__game not found. Use the development build (npm run dev), not a production build.');
  }

  // The PBR terrain material loads its textures asynchronously and logs its mode once ready.
  while (Date.now() < deadline && !session.logs.some((line) => line.includes('[terrain] material mode:'))) {
    await sleep(200);
  }
  await sleep(500);

  // Pointer lock is not available in headless Chrome: use the game's drag-look fallback.
  await session.evaluate(`(() => {
    HTMLCanvasElement.prototype.requestPointerLock = undefined;
    document.querySelector('#start-button')?.click();
    return true;
  })()`);
  await sleep(800);
}

/** Fixes the camera on a named view by replacing the third-person camera update. */
export async function setView(session, view) {
  await session.evaluate(`(() => {
    const game = window.__game;
    game.thirdPerson.update = function () {
      this.camera.position.set(${view.position.join(', ')});
      this.camera.lookAt(${view.lookAt.join(', ')});
    };
    return true;
  })()`);
}

/** Terrain material mode currently shown, read from the game console log. */
export function currentTerrainMode(session) {
  for (let i = session.logs.length - 1; i >= 0; i--) {
    const match = /\[terrain\] material mode: (\w+)/.exec(session.logs[i]);
    if (match) return match[1];
  }
  return null;
}

/** Switches the terrain material mode with the T key, as the player would. */
export async function setTerrainMode(session, target) {
  if (!TERRAIN_CYCLE.includes(target)) {
    throw new Error(`Unknown terrain mode "${target}". Use: ${TERRAIN_CYCLE.join(', ')}.`);
  }
  for (let press = 0; press <= TERRAIN_CYCLE.length; press++) {
    const current = currentTerrainMode(session);
    if (current === target) {
      await sleep(250);
      return;
    }
    await session.evaluate(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' }));
      return true;
    })()`);
    const deadline = Date.now() + 2000;
    // Wait for the terrain mode log of this press, not for any console message.
    while (Date.now() < deadline && currentTerrainMode(session) === current) {
      await sleep(50);
    }
  }
  throw new Error(`Could not switch the terrain mode to "${target}" with the T key.`);
}
