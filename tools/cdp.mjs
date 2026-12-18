import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chrome executables tried in order; CHROME_PATH overrides the list. */
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function findChrome() {
  const found = CHROME_CANDIDATES.find((path) => existsSync(path));
  if (!found) {
    throw new Error('Chrome not found. Set CHROME_PATH to the Chrome executable.');
  }
  return found;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function getPageTarget(port) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((target) => target.type === 'page');
      if (page) return page;
    } catch {
      // Chrome is still starting.
    }
    await sleep(200);
  }
  throw new Error('Chrome DevTools endpoint did not answer.');
}

/**
 * Launches headless Chrome with a temporary profile and returns a small DevTools session.
 * logs collects console messages ("[type] text") and uncaught exceptions ("[exception] text").
 */
export async function launchChrome({ width = 1280, height = 720 } = {}) {
  if (typeof WebSocket === 'undefined') {
    throw new Error('Node 22 or newer is required (global WebSocket is missing).');
  }
  const chromePath = findChrome();
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), 'tfv-chrome-'));
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--ignore-gpu-blocklist',
      '--enable-gpu',
      `--window-size=${width},${height}`,
      '--force-device-scale-factor=1',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  const logs = [];
  let ws;
  try {
    const target = await getPageTarget(port);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('DevTools WebSocket failed.')), { once: true });
    });
  } catch (error) {
    chrome.kill();
    rmSync(profile, { recursive: true, force: true });
    throw error;
  }

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message ?? JSON.stringify(message.error)));
      else resolve(message.result);
    } else if (message.method === 'Runtime.consoleAPICalled') {
      const text = message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
      logs.push(`[${message.params.type}] ${text}`);
    } else if (message.method === 'Runtime.exceptionThrown') {
      logs.push(`[exception] ${message.params.exceptionDetails.text}`);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');

  /** Evaluates JavaScript in the page and returns the value. */
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    }
    return result.result.value;
  };

  const close = async () => {
    try {
      ws.close();
    } catch {
      // Already closed.
    }
    if (process.platform === 'win32' && chrome.pid) {
      spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      chrome.kill('SIGKILL');
    }
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // A locked profile file is harmless; it lives in the system temp folder.
    }
  };

  return { send, evaluate, logs, close };
}

/** Prints console errors and exceptions; returns true when there are some. */
export function reportErrors(logs) {
  const errors = logs.filter((line) => line.startsWith('[error]') || line.startsWith('[exception]'));
  if (errors.length === 0) return false;
  console.error('Console errors:');
  for (const line of errors) console.error(`  ${line}`);
  return true;
}
