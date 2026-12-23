import * as THREE from "three";
import type { MaterialName } from "./types";
import { dirtAlbedo, shellAlbedo, woodAlbedo, woodRoughness } from "./textures";

export type MaterialKit = {
  get: (name: MaterialName) => THREE.MeshPhysicalMaterial;
  shell: THREE.MeshPhysicalMaterial;
  seam: THREE.MeshPhysicalMaterial;
  scute: THREE.MeshPhysicalMaterial;
  ground: THREE.MeshStandardMaterial;
  table: THREE.MeshPhysicalMaterial;
  hazardGlow: THREE.MeshPhysicalMaterial;
  goal: THREE.MeshPhysicalMaterial;
  boost: THREE.MeshPhysicalMaterial;
};

export function createMaterials(): MaterialKit {
  const oakMap = woodAlbedo("#c4a06a", "#8a6234", [1.4, 2.2]);
  const walnutMap = woodAlbedo("#7a4e2c", "#3e2414", [1.1, 1.8]);
  const rough = woodRoughness();

  const oak = new THREE.MeshPhysicalMaterial({
    map: oakMap,
    roughnessMap: rough,
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.02,
    clearcoat: 0.62,
    clearcoatRoughness: 0.28,
  });
  const walnut = new THREE.MeshPhysicalMaterial({
    map: walnutMap,
    roughnessMap: rough,
    roughness: 0.34,
    metalness: 0.03,
    clearcoat: 0.7,
    clearcoatRoughness: 0.24,
  });
  const steel = new THREE.MeshPhysicalMaterial({
    color: 0x8d939a,
    metalness: 0.92,
    roughness: 0.28,
    clearcoat: 0.2,
  });
  const brass = new THREE.MeshPhysicalMaterial({
    color: 0xc6a15a,
    metalness: 1,
    roughness: 0.24,
    clearcoat: 0.35,
    clearcoatRoughness: 0.25,
  });
  const rubber = new THREE.MeshPhysicalMaterial({
    color: 0x2a2c2e,
    metalness: 0.05,
    roughness: 0.86,
  });
  const hazard = new THREE.MeshPhysicalMaterial({
    color: 0x6a2418,
    roughness: 0.4,
    metalness: 0.15,
    emissive: 0xff5a22,
    emissiveIntensity: 0.55,
  });
  const boost = new THREE.MeshPhysicalMaterial({
    color: 0x1d6f78,
    metalness: 0.4,
    roughness: 0.3,
    emissive: 0x1ec8c0,
    emissiveIntensity: 0.7,
    clearcoat: 0.4,
  });
  const stone = new THREE.MeshPhysicalMaterial({
    color: 0x8a8175,
    roughness: 0.84,
    metalness: 0.04,
  });

  const shell = new THREE.MeshPhysicalMaterial({
    map: shellAlbedo(),
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.62,
    clearcoatRoughness: 0.28,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xe6c79a),
    sheenRoughness: 0.45,
  });
  const seam = new THREE.MeshPhysicalMaterial({
    color: 0x5a3d24,
    roughness: 0.7,
    metalness: 0.02,
  });
  const scute = new THREE.MeshPhysicalMaterial({
    color: 0x8d6840,
    roughness: 0.34,
    metalness: 0.06,
    clearcoat: 0.7,
    clearcoatRoughness: 0.22,
  });

  const table: Record<MaterialName, THREE.MeshPhysicalMaterial> = {
    oak,
    walnut,
    steel,
    brass,
    rubber,
    hazard,
    boost,
    stone,
  };

  return {
    get: (name) => table[name],
    shell,
    seam,
    scute,
    ground: new THREE.MeshStandardMaterial({
      map: dirtAlbedo(),
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
    }),
    table: new THREE.MeshPhysicalMaterial({
      map: woodAlbedo("#9a6840", "#5c3820", [3.2, 3.2]),
      roughnessMap: rough,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.48,
      clearcoatRoughness: 0.34,
    }),
    hazardGlow: hazard,
    goal: brass,
    boost,
  };
}
