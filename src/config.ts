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
      intensity: 1.1,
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
  world: {
    terrain: {
      size: 160,
      segments: 160,
      visualSize: 240,
      visualSegments: 200,
    },
    path: {
      halfWidth: 1.6,
      spawnZ: 24,
      startZ: 40,
      flagstoneSpacing: 0.82,
    },
    temple: {
      z: -52,
      floorY: 5.6,
      plateauRadius: 15,
      plateauBlend: 9,
    },
    gate: {
      z: 19,
      pillarOffset: 2.7,
    },
    trail: {
      junctionZ: 14,
      controlX: -12,
      controlZ: 16,
      viewpointX: -29,
      viewpointZ: 11,
      halfWidth: 0.9,
      flagstoneSpacing: 0.82,
    },
    viewpoint: {
      radius: 2.4,
      flattenRadius: 2.5,
      flattenBlend: 3.2,
      parapetHeight: 0.55,
    },
    bounds: {
      halfX: 50,
      minZ: -68,
      maxZ: 46,
    },
    fog: {
      color: 0xdce7e6,
      near: 45,
      far: 220,
    },
    sky: {
      radius: 420,
      topColor: 0x5d90c4,
      horizonColor: 0xe3ebe6,
      bottomColor: 0xc5d2cd,
    },
    rocks: {
      count: 48,
    },
    bamboo: {
      stalks: 640,
    },
    bushes: {
      count: 160,
    },
    grass: {
      tufts: 3000,
      entranceTufts: 72,
      flowers: 420,
    },
    backgroundForest: {
      count: 300,
      broadleaf: 140,
    },
    mountains: {
      foothillCount: 16,
      nearCount: 20,
      farCount: 18,
      centerZ: -10,
    },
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
    spawnYaw: Math.PI,
  },
} as const;
