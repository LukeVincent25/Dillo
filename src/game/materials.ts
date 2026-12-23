import * as THREE from "three";
import type { MaterialName } from "./types";
import { metalMaps, shellMaps, stoneMaps, tableMaps, woodMaps } from "./textures";

export type MaterialKit = {
  get: (name: MaterialName) => THREE.MeshPhysicalMaterial;
  shell: THREE.MeshPhysicalMaterial;
  seam: THREE.MeshPhysicalMaterial;
  scute: THREE.MeshPhysicalMaterial;
  skin: THREE.MeshPhysicalMaterial;
  table: THREE.MeshPhysicalMaterial;
  tray: THREE.MeshPhysicalMaterial;
  hole: THREE.MeshPhysicalMaterial;
  post: THREE.MeshPhysicalMaterial;
  hazardGlow: THREE.MeshPhysicalMaterial;
  goal: THREE.MeshPhysicalMaterial;
  boost: THREE.MeshPhysicalMaterial;
};

function physical(params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial(params);
}

export function createMaterials(): MaterialKit {
  const oakMaps = woodMaps("oak");
  const walnutMaps = woodMaps("walnut");
  const steelMaps = metalMaps("steel");
  const brassMaps = metalMaps("brass");
  const stone = stoneMaps();
  const shell = shellMaps();
  const tableWood = tableMaps();

  const oak = physical({
    map: oakMaps.map,
    roughnessMap: oakMaps.roughnessMap,
    normalMap: oakMaps.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    color: 0xffffff,
    roughness: 1,
    metalness: 0.02,
    clearcoat: 0.48,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.85,
  });
  const walnut = physical({
    map: walnutMaps.map,
    roughnessMap: walnutMaps.roughnessMap,
    normalMap: walnutMaps.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    color: 0xffffff,
    roughness: 1,
    metalness: 0.03,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.8,
  });
  const steel = physical({
    map: steelMaps.map,
    roughnessMap: steelMaps.roughnessMap,
    normalMap: steelMaps.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: 0xffffff,
    metalness: 1,
    roughness: 1,
    anisotropy: 0.55,
    anisotropyRotation: Math.PI / 2,
    envMapIntensity: 1.15,
  });
  const brass = physical({
    map: brassMaps.map,
    roughnessMap: brassMaps.roughnessMap,
    normalMap: brassMaps.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    color: 0xffffff,
    metalness: 1,
    roughness: 1,
    clearcoat: 0.28,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.2,
  });
  const rubber = physical({
    color: 0x1c1e20,
    metalness: 0.04,
    roughness: 0.9,
    sheen: 0.2,
    sheenColor: new THREE.Color(0x3a3d40),
    sheenRoughness: 0.7,
    envMapIntensity: 0.4,
  });
  const hazard = physical({
    color: 0x2a1410,
    roughness: 0.42,
    metalness: 0.55,
    emissive: 0xff4a18,
    emissiveIntensity: 0.7,
    clearcoat: 0.2,
    envMapIntensity: 0.5,
  });
  const boost = physical({
    color: 0x14646c,
    metalness: 0.55,
    roughness: 0.28,
    emissive: 0x19b8b0,
    emissiveIntensity: 0.55,
    clearcoat: 0.45,
    envMapIntensity: 0.9,
  });
  const stoneMat = physical({
    map: stone.map,
    roughnessMap: stone.roughnessMap,
    normalMap: stone.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: 0xffffff,
    roughness: 1,
    metalness: 0.04,
    envMapIntensity: 0.55,
  });

  const shellMat = physical({
    map: shell.map,
    roughnessMap: shell.roughnessMap,
    normalMap: shell.normalMap,
    normalScale: new THREE.Vector2(0.62, 0.62),
    color: 0xffffff,
    roughness: 1,
    metalness: 0.03,
    clearcoat: 0.55,
    clearcoatRoughness: 0.32,
    sheen: 0.28,
    sheenColor: new THREE.Color(0xcfc3a6),
    sheenRoughness: 0.42,
    envMapIntensity: 0.85,
  });
  const seam = physical({
    color: 0x241c16,
    roughness: 0.68,
    metalness: 0.02,
    sheen: 0.18,
    sheenColor: new THREE.Color(0xc98978),
    sheenRoughness: 0.55,
  });
  const scute = physical({
    map: shell.map,
    roughnessMap: shell.roughnessMap,
    normalMap: shell.normalMap,
    color: 0xe7dcc4,
    roughness: 1,
    metalness: 0.04,
    clearcoat: 0.62,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.9,
  });
  const skin = physical({
    color: 0xd08a7a,
    roughness: 0.52,
    metalness: 0.02,
    sheen: 0.4,
    sheenColor: new THREE.Color(0xe0a090),
    sheenRoughness: 0.45,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
  });

  const table: Record<MaterialName, THREE.MeshPhysicalMaterial> = {
    oak,
    walnut,
    steel,
    brass,
    rubber,
    hazard,
    boost,
    stone: stoneMat,
  };

  return {
    get: (name) => table[name],
    shell: shellMat,
    seam,
    scute,
    skin,
    table: physical({
      map: tableWood.map,
      roughnessMap: tableWood.roughnessMap,
      normalMap: tableWood.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      color: 0xffffff,
      roughness: 1,
      metalness: 0.02,
      clearcoat: 0.38,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.7,
    }),
    tray: walnut,
    hole: physical({
      color: 0x1a120c,
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
      envMapIntensity: 0.2,
    }),
    post: walnut,
    hazardGlow: hazard,
    goal: brass,
    boost,
  };
}
