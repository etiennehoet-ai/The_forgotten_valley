#!/usr/bin/env node
/**
 * Captures headless screenshots of named views with a temporary Chrome profile.
 * Run against the dev server: npm run dev, then npm run shot -- [options].
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchChrome, reportErrors, sleep } from './cdp.mjs';
import { TERRAIN_CYCLE, openGame, setView } from './game.mjs';
import { DEFAULT_SHOT_VIEWS, resolveViews, viewListLines } from './views.mjs';

const USAGE = `Capture headless screenshots of named views.

Usage: node tools/shot.mjs [options]

Options:
  --url <url>        Dev server URL (default http://127.0.0.1:5173/)
  --out <dir>        Output folder (default <temp>/tfv-shots)
  --views <list>     Comma list or "all" (default ${DEFAULT_SHOT_VIEWS.join(',')})
  --mode <mode>      Terrain material: ${TERRAIN_CYCLE.join(', ')} (default new)
  --width <px>       Window width (default 1280)
  --height <px>      Window height (default 720)
  --quality <n>      JPEG quality, 1-100 (default 82)
  --crop <x,y,w,h>   Capture only this rectangle in pixels (default full view)
  --list             List view names and exit
  --help             Show this help`;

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

/** Parses "x,y,width,height" in pixels. */
function parseCrop(value) {
  const parts = value.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    throw new Error(`Invalid --crop "${value}". Use x,y,width,height in pixels, for example 320,180,640,360.`);
  }
  const [x, y, width, height] = parts.map((part) => Math.round(part));
  if (x < 0 || y < 0 || width <= 0 || height <= 0) {
    throw new Error(`Invalid --crop "${value}". x and y must be >= 0, width and height > 0.`);
  }
  return { x, y, width, height };
}

/** Keeps the crop inside the viewport and warns when it had to be reduced. */
function clampCrop(crop, viewportWidth, viewportHeight) {
  const right = Math.min(crop.x + crop.width, viewportWidth);
  const bottom = Math.min(crop.y + crop.height, viewportHeight);
  if (right <= crop.x || bottom <= crop.y) {
    throw new Error(`--crop starts outside the ${viewportWidth}x${viewportHeight} viewport.`);
  }
  const clamped = { x: crop.x, y: crop.y, width: right - crop.x, height: bottom - crop.y };
  if (clamped.width !== crop.width || clamped.height !== crop.height) {
    console.warn(`Crop reduced to fit the viewport: ${clamped.width}x${clamped.height} at ${clamped.x},${clamped.y}.`);
  }
  return clamped;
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

  const url = new URL(options.url ?? 'http://127.0.0.1:5173/');
  if (options.mode !== undefined) {
    if (!TERRAIN_CYCLE.includes(options.mode)) {
      throw new Error(`Unknown terrain mode "${options.mode}". Use: ${TERRAIN_CYCLE.join(', ')}.`);
    }
    url.searchParams.set('terrain', options.mode);
  }
  const outDir = options.out ?? join(tmpdir(), 'tfv-shots');
  const width = Number(options.width ?? 1280);
  const height = Number(options.height ?? 720);
  const quality = Number(options.quality ?? 82);
  const views = resolveViews(options.views ?? DEFAULT_SHOT_VIEWS.join(','));
  let crop = options.crop !== undefined ? parseCrop(options.crop) : null;
  mkdirSync(outDir, { recursive: true });

  const session = await launchChrome({ width, height });
  try {
    await openGame(session, url.toString());
    if (crop) {
      const metrics = await session.send('Page.getLayoutMetrics');
      crop = clampCrop(
        crop,
        Math.round(metrics.cssLayoutViewport.clientWidth),
        Math.round(metrics.cssLayoutViewport.clientHeight),
      );
    }
    for (const view of views) {
      await setView(session, view);
      await sleep(500);
      const params = { format: 'jpeg', quality };
      if (crop) params.clip = { ...crop, scale: 1 };
      const shot = await session.send('Page.captureScreenshot', params);
      const file = join(outDir, `${view.name}.jpg`);
      writeFileSync(file, Buffer.from(shot.data, 'base64'));
      const cropInfo = crop ? ` [crop ${crop.width}x${crop.height} at ${crop.x},${crop.y}]` : '';
      console.log(`${view.name} (${view.label}): ${file}${cropInfo}`);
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
