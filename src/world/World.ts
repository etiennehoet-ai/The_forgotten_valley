import * as THREE from 'three';
import type { Physics } from '../physics/Physics';
import { createBamboo } from './Bamboo';
import { createBushes } from './Bushes';
import { createGrass } from './Grass';
import { createMountains } from './Mountains';
import { createPath } from './Path';
import { createRocks } from './Rocks';
import { createSky } from './Sky';
import { createTemple } from './Temple';
import { createTerrain } from './Terrain';
import { createTrees } from './Trees';

/**
 * First valley of The Forgotten Valley (Iteration 02, sub-step 02.2).
 * Assembles terrain, path, rocks, vegetation, temple, background mountains and sky.
 */
export function createWorld(physics: Physics): THREE.Group {
  const group = new THREE.Group();
  group.name = 'World';

  group.add(
    createSky(),
    createTerrain(physics),
    createMountains(),
    createPath(),
    createRocks(physics),
    createBamboo(),
    createTrees(physics),
    createBushes(),
    createGrass(),
    createTemple(physics),
  );

  return group;
}
