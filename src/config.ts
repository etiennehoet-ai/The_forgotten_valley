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
    // Upper bound on rendered pixels (2560x1440): larger screens render below native
    // resolution and are upscaled by the browser. 1080p at pixel ratio 1 is unaffected.
    maxPixels: 3_700_000,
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
    terrainMaterial: {
      textures: {
        // orm.jpg packs R = ambient occlusion and G = roughness in one linear data texture.
        grass: {
          color: 'assets/textures/terrain/grass_color.jpg',
          normal: 'assets/textures/terrain/grass_normal.jpg',
          orm: 'assets/textures/terrain/grass_orm.jpg',
        },
        dirt: {
          color: 'assets/textures/terrain/dirt_color.jpg',
          normal: 'assets/textures/terrain/dirt_normal.jpg',
          orm: 'assets/textures/terrain/dirt_orm.jpg',
        },
        rock: {
          color: 'assets/textures/terrain/rock_color.jpg',
          normal: 'assets/textures/terrain/rock_normal.jpg',
          orm: 'assets/textures/terrain/rock_orm.jpg',
        },
      },
      // Size in meters of one texture repeat. Slightly above the source physical size
      // (grass 2.51 m, dirt 1.40 m) to keep close-up detail and hide tiling.
      tileMeters: { grass: 3.2, dirt: 2.0, rock: 3.5 },
      // Larger, rotated rock repeat blended in with camera distance to hide tiling on far cliffs.
      // fadeStart and fadeEnd are camera distances in meters; normalStrength scales the rock relief far away.
      rockFar: { tileMeters: 11.5, fadeStart: 28, fadeEnd: 90, normalStrength: 0.35 },
      tint: { grass: 0xe6f0d0, dirt: 0xf2ece0, rock: 0xe9eef2 },
      normalStrength: { grass: 1.0, dirt: 1.0, rock: 1.0 },
      roughness: { grass: 0.95, dirt: 0.96, rock: 0.92 },
      aoStrength: 0.35,
      contactStrength: 0.5,
      macroStrength: 0.14,
      anisotropy: 4,
      // Spatial blend from the old vertex-color look to the new material inside this zone.
      testZone: { centerX: -14, centerZ: -8, innerRadius: 20, outerRadius: 42, warp: 6 },
      // Extra ground zones layered over the grass and dirt.
      // Scales are noise cells per metre, thresholds are noise values (0..1), weights are blend strengths (0..1).
      // Tints multiply the texture color; colors are sRGB hex values, like tint above.
      zones: {
        // Bare earth patches in the meadow.
        bareEarth: {
          scale: 0.075,
          edge: 0.15,
          threshold: { low: 0.66, high: 0.86 },
          weight: 0.7,
        },
        // Short, trampled grass: patches in the meadow and a band along the dirt edges.
        shortGrass: {
          scale: 0.09,
          threshold: { low: 0.45, high: 0.75 },
          edgeBand: { low: 0.15, high: 0.7, weight: 0.85 },
          uvScale: 1.65,
          tint: [1.1, 1.06, 0.84],
          weight: 0.5,
          normalScale: 0.35,
        },
        // Dead leaves: warm speckles on the forest floor and along the dirt edges.
        leaves: {
          scale: 0.07,
          edge: 0.12,
          threshold: { low: 0.46, high: 0.76 },
          edgeBand: { low: 0.2, high: 0.75, weight: 0.8 },
          speckScale: { large: 3.2, small: 6.5 },
          dots: { low: 0.38, high: 0.68 },
          dirtFade: 0.6,
          colors: { dark: 0x865d30, mid: 0xaa8142, highlight: 0xb58945 },
          highlightThreshold: { low: 0.72, high: 0.92 },
          weight: 0.85,
          roughness: 0.9,
          roughnessWeight: 0.6,
        },
        // Small pebbles: grey dots on dirt, bare earth and short grass, with a dark rim.
        pebbles: {
          scale: 6.5,
          patchScale: 0.42,
          patchThreshold: { low: 0.35, high: 0.7 },
          ground: { dirt: 0.9, bareEarth: 0.6, shortGrass: 0.35 },
          core: { low: 0.74, high: 0.82 },
          rim: { low: 0.64, high: 0.74 },
          rimDark: 0.35,
          uvScale: 1.4,
          tint: [0.78, 0.76, 0.7],
          weight: 0.85,
          roughness: 0.85,
          normalScale: 0.6,
        },
      },
    },
    path: {
      halfWidth: 1.6,
      spawnZ: 24,
      startZ: 40,
      flagstoneSpacing: 0.82,
      // Size in meters of one stone texture repeat on the flagstones and trail stones.
      stoneTextureMeters: 0.8,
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
    // Horizontal wind direction (x, z), shared by the plants (wind.ts) and the clouds.
    wind: { direction: [0.85, 0.53] },
    sky: {
      radius: 420,
      topColor: 0x3f76b5,
      midColor: 0x9dc0de,
      horizonColor: 0xeaf0e8,
      bottomColor: 0xc5d2cd,
      // Gradient thresholds along d.y (sine of the elevation): horizon to mid color between
      // toMid[0] and toMid[1], mid to top color between toTop[0] and toTop[1], bottom color
      // below bottomEnd.
      gradient: { toMid: [0.02, 0.28], toTop: [0.18, 0.85], bottomEnd: -0.22 },
      // Sun disc and halo, placed along CONFIG.lighting.sun.offset. discEdge is the softness of
      // the disc edge (cosine units around discSize); cloudFade is how much the cloud mask in
      // front of the sun hides the halo, the horizon glow and the disc (0 = not hidden,
      // 1 = fully hidden).
      sun: {
        color: 0xfff3d4,
        discSize: 0.9992,
        discEdge: 0.0003,
        discStrength: 1.6,
        haloStrength: 0.9,
        // Halo = sum of sunDot^powers[i] * weights[i] around the sun direction.
        halo: { powers: [4, 24, 120], weights: [0.22, 0.5, 0.55] },
        // Warm glow on the sun side below height (d.y): sunDot^power.
        glow: { power: 2, height: 0.35 },
        cloudFade: { halo: 0.75, glow: 0.4, disc: 0.85 },
      },
      // Fine high clouds drifting along world.wind.direction: coverage 0..1 (higher = more sky
      // covered), edge is the softness of the cloud border, stretch elongates clouds along the
      // wind and speed is in cloud-plane units per second. detailSpeed multiplies the cloud
      // speed for the detail layer (detailWeights are the weights of its two octaves). Clouds
      // fade into the horizon haze between horizonFade[0] and horizonFade[1] (d.y is the sine
      // of the elevation). plane.offset lifts the cloud layer above the horizon and plane.min
      // clamps the projection near the horizon.
      clouds: {
        coverage: 0.54,
        edge: 0.15,
        detailErosion: 0.26,
        detailSpeed: 0.6,
        detailWeights: [0.65, 0.35],
        scale: 1.6,
        detailScale: 4.8,
        stretch: 2.3,
        opacity: 0.74,
        speed: 0.018,
        horizonFade: [0.015, 0.16],
        plane: { offset: 0.14, min: 0.06 },
        shadeColor: 0xb6c6d4,
        lightColor: 0xfff7ea,
        // Cloud colour mix (0 = shadeColor, 1 = lightColor):
        // base + sunGain * sunDot^sunPower - thicknessDarken * puffs.
        lighting: { base: 0.54, sunGain: 0.5, sunPower: 1.5, thicknessDarken: 0.2 },
        // Thin cirrus veil: longer streaks, higher and faster than the puffs.
        cirrus: { coverage: 0.52, edge: 0.22, stretch: 6.0, scale: 1.1, opacity: 0.45, speed: 1.7 },
      },
      // Slow cloud passages: the sun, the sky and the fog dim a little, then come back.
      // speed is in noise cells per second (one cell is about 20 s); between the noise
      // thresholds start and end the sun visibility drops from 1 to 0; sunMin and
      // hemisphereMin are light intensity factors under a cloud; skyDim multiplies the sky
      // colour there and sunPowerMin is the minimum strength of the sun halo and disc.
      passages: {
        speed: 0.05,
        start: 0.55,
        end: 0.88,
        sunMin: 0.72,
        hemisphereMin: 0.88,
        fogTint: 0xb4c5cb,
        skyDim: 0.86,
        sunPowerMin: 0.3,
      },
    },
    rocks: {
      count: 48,
      // Textured rock material (see rockMaterial.ts): texture repeat size in meters and surface tuning.
      textureMeters: 2.2,
      normalStrength: 1.0,
      aoStrength: 0.5,
      mossStrength: 0.55,
      lichenStrength: 0.7,
      roughness: 0.95,
    },
    bamboo: {
      stalks: 640,
      // Culm texture (one tile per internode) and leaf spray atlas (4×4 cells, see art/blender/build_bamboo_textures.py).
      culmTexture: 'assets/textures/bamboo/bamboo_culm.png',
      culmNormal: 'assets/textures/bamboo/bamboo_culm_normal.png',
      leafAtlas: 'assets/textures/bamboo/bamboo_leaf_atlas.png',
    },
    bushes: {
      count: 160,
      // Leaf cluster atlas (4×4 cells, see art/blender/build_bush_atlas.py).
      leafAtlas: 'assets/textures/bushes/bush_leaf_atlas.png',
    },
    grass: {
      tufts: 3000,
      entranceTufts: 72,
      flowers: 340,
      // Dense meadow patches (see Grass.ts): extra tufts and poppies packed into a few open spots.
      // Set both to 0 to turn the dense patches off.
      meadowTufts: 1500,
      meadowFlowers: 150,
      // Side-to-side sway of the 3D grass blades at the tip, in metres. 0 turns the wind off.
      windStrength: 0.055,
    },
    mountains: {
      foothillCount: 16,
      nearCount: 20,
      farCount: 18,
      centerZ: -10,
      // World-space rock detail and horizontal strata for the low-poly mountain bands.
      // rockTileMeters: size of one rock texture repeat; strataMeters: average height of one layer.
      // Colors are sRGB hex values: rock and strata tones, and the lower-slope tint up to footHeight.
      material: {
        rockTileMeters: 16,
        strataMeters: 9,
        strataStrength: 0.75,
        footHeight: 18,
        // Share of the mountain colour that remains at the fog limit (1 = hidden by fog).
        hazeMax: 0.68,
        foothill: { rock: 0x5e7363, strata: 0x8f9180, foot: 0x4a6547 },
        near: { rock: 0x5d7369, strata: 0xa3a28e, foot: 0x4f6a57 },
        far: { rock: 0x6b8599, strata: 0xb2c2ca, foot: 0x819baa },
      },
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
