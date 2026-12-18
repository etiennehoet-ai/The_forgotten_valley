import * as THREE from 'three';
import type { Physics } from '../physics/Physics';
import { createBamboo } from './Bamboo';
import { createBushes } from './Bushes';
import { createGate } from './Gate';
import { createGrass } from './Grass';
import type { WorldModels } from './modelAssets';
import { createMountains } from './Mountains';
import { createPath } from './Path';
import { createRocks } from './Rocks';
import { createSky, type Sky } from './Sky';
import { createTemple } from './Temple';
import { createTerrain } from './Terrain';
import { createTrees } from './Trees';
import { createViewpoint } from './Viewpoint';

/**
 * First valley of The Forgotten Valley (Iteration 02, sub-step 02.2).
 * Assembles terrain, path, secondary trail, entrance gate, rocks, vegetation,
 * temple, viewpoint, background mountains and sky.
 */
export interface World {
  group: THREE.Group;
  sky: Sky;
}

export function createWorld(physics: Physics, models: WorldModels): World {
  const group = new THREE.Group();
  group.name = 'World';
  const sky = createSky();

  group.add(
    sky.mesh,
    createTerrain(physics),
    createMountains(),
    createPath(),
    createGate(physics),
    createRocks(physics),
    createBamboo(physics),
    createTrees(physics, models),
    createBushes(),
    createGrass(),
    createTemple(physics),
    createViewpoint(physics),
  );

  return { group, sky };
}
