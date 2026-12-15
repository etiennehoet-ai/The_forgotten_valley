/**
 * Central configuration for the game.
 * All tunable values live here so they are easy to find and adjust.
 */
export const CONFIG = {
  scene: {
    backgroundColor: 0xa9c4d8,
  },
  renderer: {
    maxPixelRatio: 2,
  },
  camera: {
    fov: 55,
    near: 0.1,
    far: 500,
    distance: 7,
    minDistance: 3,
    maxDistance: 13,
    heightOffset: 1.45,
    initialPitch: 0.26,
    minPitch: -0.12,
    maxPitch: 1.05,
    sensitivity: 0.0024,
    followSmoothing: 14,
    zoomSpeed: 0.0035,
    minCollisionDistance: 0.2,
    hidePlayerDistance: 0.9,
  },
  lighting: {
    hemisphere: {
      skyColor: 0xd7e7f5,
      groundColor: 0x414d37,
      intensity: 0.95,
    },
    sun: {
      color: 0xfff0d4,
      intensity: 2.6,
      offset: [20, 30, 14],
      shadowMapSize: 2048,
      shadowArea: 26,
      shadowFar: 120,
    },
  },
  environment: {
    groundSize: 80,
    groundColor: 0x4f6b3a,
    placeholderColor: 0x8d8678,
    placeholderRadius: 1.6,
    placeholderDetail: 0,
  },
  player: {
    radius: 0.32,
    halfHeight: 0.56,
    walkSpeed: 4.2,
    runSpeed: 7.2,
    jumpSpeed: 7.6,
    gravity: -21,
    acceleration: 12,
    rotationSpeed: 12,
    spawnPosition: [0, 0.15, 7],
    spawnYaw: Math.PI,
  },
} as const;
