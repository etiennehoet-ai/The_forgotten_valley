import type { LookMode } from '../core/Input';

const HUD_POINTER =
  'ZQSD se déplacer · Souris regarder · Maj courir · Espace sauter · Molette zoom · T comparer le sol · Échap pause';
const HUD_DRAG =
  'ZQSD se déplacer · Clic maintenu + souris regarder · Maj courir · Espace sauter · Molette zoom · T comparer le sol · Échap pause';

function getElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element #${id} in index.html`);
  }
  return element;
}

export interface UiCallbacks {
  onStart: () => void;
  onResume: () => void;
}

/**
 * Minimal overlay UI: start screen, pause screen and control hint.
 */
export class Ui {
  private readonly startScreen: HTMLElement;
  private readonly pauseScreen: HTMLElement;
  private readonly hud: HTMLElement;

  constructor(callbacks: UiCallbacks) {
    this.startScreen = getElement('start-screen');
    this.pauseScreen = getElement('pause-screen');
    this.hud = getElement('hud');

    getElement('start-button').addEventListener('click', callbacks.onStart);
    getElement('resume-button').addEventListener('click', callbacks.onResume);
  }

  showStart(): void {
    this.startScreen.classList.remove('hidden');
    this.pauseScreen.classList.add('hidden');
    this.hud.classList.add('hidden');
  }

  showPlaying(lookMode: LookMode): void {
    this.hud.textContent = lookMode === 'drag' ? HUD_DRAG : HUD_POINTER;
    this.startScreen.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.hud.classList.remove('hidden');
  }

  showPause(): void {
    this.startScreen.classList.add('hidden');
    this.pauseScreen.classList.remove('hidden');
    this.hud.classList.add('hidden');
  }
}
