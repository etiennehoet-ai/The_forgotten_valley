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
    position: [9, 5, 12],
    target: [0, 1.2, 0],
  },
  lighting: {
    hemisphere: {
      skyColor: 0xbfd8ff,
      groundColor: 0x3b3326,
      intensity: 1.0,
    },
    sun: {
      color: 0xfff1d6,
      intensity: 2.8,
      position: [20, 30, 14],
      shadowMapSize: 2048,
      shadowArea: 30,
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
} as const;
