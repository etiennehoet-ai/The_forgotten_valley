#!/usr/bin/env node
/**
 * Measures GPU frame time for each terrain material mode (T key comparison).
 * Run against the dev server: npm run dev, then npm run fps -- [options].
 */
import { launchChrome, reportErrors, sleep } from './cdp.mjs';
import { TERRAIN_CYCLE, openGame, setTerrainMode, setView } from './game.mjs';
import { DEFAULT_FPS_VIEWS, resolveViews, viewListLines } from './views.mjs';

const USAGE = `Measure GPU frame time per terrain material mode (T key comparison).

Usage: node tools/fps.mjs [options]

Options:
  --url <url>        Dev server URL (default http://127.0.0.1:5173/)
  --views <list>     Comma list or "all" (default ${DEFAULT_FPS_VIEWS.join(',')})
  --modes <list>     Terrain modes to compare (default new,old); allowed: ${TERRAIN_CYCLE.join(', ')}
  --rounds <n>       Alternating rounds (default 5)
  --frames <n>       Frames per measurement (default 50)
  --width <px>       Window width (default 1920)
  --height <px>      Window height (default 1080)
  --list             List view names and exit
  --help             Show this help

Method: pauses the game loop, renders the scene and reads one pixel back so the call
waits for the GPU. Game logic is excluded. Each measurement keeps the median frame time.
Rounds alternate the modes to average out GPU clock drift.`;

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument: ${arg}`);
    const key = arg.slice(2);
    if (key === 'help' || key === 'list') {
      options[key] = true;
      continue;
    }
    const value = argv[++i];
    if (value === undefined) throw new Error(`Missing value for ${arg}`);
    options[key] = value;
  }
  return options;
}

function median(sorted) {
  return sorted[Math.floor(sorted.length / 2)];
}

/** Pauses the game loop and times render + readPixels(1x1); readPixels waits for the GPU. */
async function measureView(session, frames) {
  await session.evaluate(`(() => { window.__game.renderer.webgl.setAnimationLoop(null); return true; })()`);
  const times = await session.evaluate(`(() => {
    const game = window.__game;
    const gl = game.renderer.webgl.getContext();
    const pixel = new Uint8Array(4);
    for (let i = 0; i < 8; i++) {
      game.renderer.webgl.render(game.scene, game.camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    }
    const samples = [];
    for (let i = 0; i < ${frames}; i++) {
      const start = performance.now();
      game.renderer.webgl.render(game.scene, game.camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      samples.push(performance.now() - start);
    }
    return samples;
  })()`);
  await session.evaluate(`(() => { window.__game.start(); return true; })()`);
  times.sort((a, b) => a - b);
  return { median: median(times), p95: times[Math.floor(times.length * 0.95)] };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }
  if (options.list) {
    console.log(viewListLines().join('\n'));
    return;
  }

  const url = options.url ?? 'http://127.0.0.1:5173/';
  const width = Number(options.width ?? 1920);
  const height = Number(options.height ?? 1080);
  const rounds = Number(options.rounds ?? 5);
  const frames = Number(options.frames ?? 50);
  const views = resolveViews(options.views ?? DEFAULT_FPS_VIEWS.join(','));
  const modes = (options.modes ?? 'new,old').split(',').map((mode) => mode.trim()).filter(Boolean);
  for (const mode of modes) {
    if (!TERRAIN_CYCLE.includes(mode)) {
      throw new Error(`Unknown terrain mode "${mode}". Use: ${TERRAIN_CYCLE.join(', ')}.`);
    }
  }

  const session = await launchChrome({ width, height });
  try {
    await openGame(session, url);
    const gpu = await session.evaluate(`(() => {
      const gl = window.__game.renderer.webgl.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const canvas = window.__game.renderer.webgl.domElement;
      return {
        name: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
        canvas: canvas.width + 'x' + canvas.height,
      };
    })()`);
    console.log(`GPU: ${gpu.name} | canvas: ${gpu.canvas} | rounds: ${rounds} | frames: ${frames}`);

    // Warm-up so the GPU clocks settle before measuring.
    await session.evaluate(`(() => {
      const game = window.__game;
      game.renderer.webgl.setAnimationLoop(null);
      for (let i = 0; i < 400; i++) game.renderer.webgl.render(game.scene, game.camera);
      game.start();
      return true;
    })()`);
    await sleep(3000);

    const samples = new Map();
    for (let round = 0; round < rounds; round++) {
      for (const mode of modes) {
        await setTerrainMode(session, mode);
        for (const view of views) {
          await setView(session, view);
          await sleep(250);
          const result = await measureView(session, frames);
          const key = `${mode}|${view.name}`;
          if (!samples.has(key)) samples.set(key, []);
          samples.get(key).push(result.median);
          console.log(
            `round ${round} | ${mode.padEnd(4)} | ${view.name.padEnd(9)} | ${result.median.toFixed(2)} ms (p95 ${result.p95.toFixed(2)})`,
          );
        }
      }
    }

    console.log('\nSummary (median of round medians)');
    console.log(`${'view'.padEnd(10)}${modes.map((mode) => mode.padEnd(11)).join('')}écart`);
    for (const view of views) {
      const medians = modes.map((mode) => {
        const list = [...samples.get(`${mode}|${view.name}`)].sort((a, b) => a - b);
        return median(list);
      });
      const cells = modes.map((mode, index) => `${medians[index].toFixed(2)} ms`.padEnd(11)).join('');
      const delta = modes.length > 1 ? `${(medians[0] - medians[1] >= 0 ? '+' : '')}${(medians[0] - medians[1]).toFixed(2)} ms` : '';
      console.log(`${view.name.padEnd(10)}${cells}${delta}`);
    }
  } finally {
    await session.close();
  }
  if (reportErrors(session.logs)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
