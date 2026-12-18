/**
 * Named camera views for the dev tools, in world metres.
 * position is the camera, lookAt is the point it faces.
 */
export const VIEWS = {
  spawn: { label: 'départ (portail)', position: [5, 3, 27], lookAt: [0, 0.4, 14] },
  path: { label: 'chemin', position: [1.5, 2, 15], lookAt: [-1.5, 0.2, 9] },
  ground: { label: 'sol, gros plan', position: [-1, 1.5, 13], lookAt: [-4, 0, 10] },
  meadow: { label: 'pré', position: [-4, 2.4, 28], lookAt: [-7, 0.2, 17] },
  trail: { label: 'sentier', position: [-12, 2.6, 20], lookAt: [-18, 0.3, 13] },
  overview: { label: 'vue ensemble', position: [-8, 12, 8], lookAt: [-10, 0, -8] },
  rock: { label: 'rocher, gros plan', position: [-2.5, 1.8, 14.5], lookAt: [-5.5, 0.4, 11] },
  temple: { label: 'temple', position: [9, 10.5, -34], lookAt: [9, 7, -52] },
  cliff: { label: 'falaises lointaines', position: [2, 2.4, 14], lookAt: [-16, 9, -45] },
  mountains: { label: 'montagnes (vue haute)', position: [0, 28, -10], lookAt: [2, 42, -160] },
  flowers: { label: 'fleurs, gros plan', position: [3.0, 1.5, 14.4], lookAt: [4.6, 0.35, 11.6] },
  sky: { label: 'ciel vers le soleil', position: [-4, 2.4, 28], lookAt: [16.7, 33.4, 42.5] },
  clouds: { label: 'ciel et nuages', position: [0, 2.6, 20], lookAt: [4, 16, -25] },
};

export const DEFAULT_SHOT_VIEWS = ['spawn', 'ground', 'overview'];
export const DEFAULT_FPS_VIEWS = ['ground', 'overview', 'spawn'];

/** Resolves a comma-separated list or "all" into view entries. */
export function resolveViews(list) {
  const names =
    list === 'all'
      ? Object.keys(VIEWS)
      : list
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean);
  const unknown = names.filter((name) => !(name in VIEWS));
  if (unknown.length > 0) {
    throw new Error(`Unknown view(s): ${unknown.join(', ')}. Available: ${Object.keys(VIEWS).join(', ')}.`);
  }
  return names.map((name) => ({ name, ...VIEWS[name] }));
}

/** Lines for --list. */
export function viewListLines() {
  return Object.entries(VIEWS).map(([name, view]) => `  ${name.padEnd(10)} ${view.label}`);
}
