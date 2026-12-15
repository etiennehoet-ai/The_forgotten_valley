export type LookMode = 'pointer' | 'drag';

/**
 * Keyboard and mouse state, captured only while the game is in play.
 * Look input uses pointer lock when available. If pointer lock is refused
 * (for example inside an embedded browser), the camera rotates while the
 * left mouse button is held on the canvas.
 */
export class Input {
  private readonly canvas: HTMLElement;
  private readonly keys = new Set<string>();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private wheelDelta = 0;
  private jumpQueued = false;
  private capture = false;
  private dragLook = false;
  private dragging = false;
  private lastDragX = 0;
  private lastDragY = 0;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('mousedown', this.handleMouseDown);
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  setCapture(enabled: boolean): void {
    this.capture = enabled;
    if (!enabled) {
      this.clear();
      this.dragging = false;
    }
  }

  setDragLook(enabled: boolean): void {
    this.dragLook = enabled;
    if (!enabled) {
      this.dragging = false;
    }
  }

  /**
   * Forward/backward axis from Z (AZERTY), W (QWERTY) and the arrow keys.
   * Physical key codes are used so both keyboard layouts work.
   */
  get forwardAxis(): number {
    const forward = this.isDown('KeyW') || this.isDown('KeyZ') || this.isDown('ArrowUp');
    const backward = this.isDown('KeyS') || this.isDown('ArrowDown');
    return (forward ? 1 : 0) - (backward ? 1 : 0);
  }

  /**
   * Left/right axis from Q/D (AZERTY), A/D (QWERTY) and the arrow keys.
   */
  get rightAxis(): number {
    const right = this.isDown('KeyD') || this.isDown('ArrowRight');
    const left = this.isDown('KeyA') || this.isDown('KeyQ') || this.isDown('ArrowLeft');
    return (right ? 1 : 0) - (left ? 1 : 0);
  }

  get running(): boolean {
    return this.isDown('ShiftLeft') || this.isDown('ShiftRight');
  }

  consumeJump(): boolean {
    const queued = this.jumpQueued;
    this.jumpQueued = false;
    return queued;
  }

  consumeMouseDelta(): { x: number; y: number } {
    const delta = { x: this.mouseDeltaX, y: this.mouseDeltaY };
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return delta;
  }

  consumeWheel(): number {
    const delta = this.wheelDelta;
    this.wheelDelta = 0;
    return delta;
  }

  clear(): void {
    this.keys.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.wheelDelta = 0;
    this.jumpQueued = false;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
  }

  private isDown(code: string): boolean {
    return this.keys.has(code);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.capture) {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) {
        this.jumpQueued = true;
      }
    }
    this.keys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.clear();
    this.dragging = false;
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (!this.capture || !this.dragLook || event.button !== 0) {
      return;
    }
    this.dragging = true;
    this.lastDragX = event.clientX;
    this.lastDragY = event.clientY;
  };

  private readonly handleMouseUp = (): void => {
    this.dragging = false;
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!this.capture) {
      return;
    }
    if (this.pointerLocked) {
      this.mouseDeltaX += event.movementX;
      this.mouseDeltaY += event.movementY;
      return;
    }
    if (this.dragLook && this.dragging) {
      this.mouseDeltaX += event.clientX - this.lastDragX;
      this.mouseDeltaY += event.clientY - this.lastDragY;
      this.lastDragX = event.clientX;
      this.lastDragY = event.clientY;
    }
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    if (!this.capture) {
      return;
    }
    event.preventDefault();
    this.wheelDelta += event.deltaY;
  };
}
