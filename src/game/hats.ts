import * as THREE from "three";

/** Exactly five hats. Do not add skins, material packs, or extra cosmetics here. */
export const HAT_IDS = ["bandana", "straw", "cowboy", "tophat", "crown"] as const;
export type HatId = (typeof HAT_IDS)[number];

export type HatDefinition = {
  id: HatId;
  name: string;
  unlockLevel: number;
};

export const HATS: readonly HatDefinition[] = [
  { id: "bandana", name: "Bandana", unlockLevel: 1 },
  { id: "straw", name: "Straw hat", unlockLevel: 6 },
  { id: "cowboy", name: "Cowboy hat", unlockLevel: 12 },
  { id: "tophat", name: "Top hat", unlockLevel: 20 },
  { id: "crown", name: "Crown", unlockLevel: 30 },
];

const HAT_BY_ID = new Map(HATS.map((hat) => [hat.id, hat]));

export function isHatId(value: unknown): value is HatId {
  return typeof value === "string" && HAT_BY_ID.has(value as HatId);
}

export function getHat(id: HatId): HatDefinition {
  const hat = HAT_BY_ID.get(id);
  if (!hat) throw new Error(`Unknown hat: ${id}`);
  return hat;
}

export function hatsUnlockedAt(level: number): HatId[] {
  return HATS.filter((hat) => hat.unlockLevel <= level).map((hat) => hat.id);
}

export function isHatUnlocked(id: HatId, highestLevelReached: number): boolean {
  return getHat(id).unlockLevel <= highestLevelReached;
}

function cloth(color: number, roughness: number, metalness = 0.04): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    clearcoat: metalness > 0.4 ? 0.45 : 0.12,
    clearcoatRoughness: 0.35,
  });
}

function addMesh(
  group: THREE.Group,
  mesh: THREE.Mesh,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function createBandana(radius: number): THREE.Group {
  const group = new THREE.Group();
  const fabric = cloth(0xb4232c, 0.72);
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.8, radius * 0.14, 10, 28), fabric);
  wrap.rotation.x = Math.PI / 2;
  addMesh(group, wrap, 0, radius * 0.5, 0);
  addMesh(group, new THREE.Mesh(new THREE.SphereGeometry(radius * 0.16, 10, 8), fabric), radius * 0.68, radius * 0.46, radius * 0.3);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.16, radius * 0.46, radius * 0.1), fabric);
  tail.rotation.z = 0.45;
  tail.rotation.x = 0.2;
  addMesh(group, tail, radius * 0.84, radius * 0.22, radius * 0.24);
  const tailB = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.13, radius * 0.34, radius * 0.09), fabric);
  tailB.rotation.z = 0.15;
  addMesh(group, tailB, radius * 0.76, radius * 0.26, radius * 0.42);
  return group;
}

function createStraw(radius: number): THREE.Group {
  const group = new THREE.Group();
  const straw = cloth(0xd7b56a, 0.82, 0.02);
  const bandMat = cloth(0x3f6b3a, 0.55);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.18, radius * 1.18, radius * 0.06, 28), straw);
  addMesh(group, brim, 0, radius * 0.9, 0);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.4, radius * 0.48, radius * 0.36, 20), straw);
  addMesh(group, crown, 0, radius * 1.1, 0);
  const band = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.46, radius * 0.045, 8, 20), bandMat);
  band.rotation.x = Math.PI / 2;
  addMesh(group, band, 0, radius * 0.98, 0);
  return group;
}

function createCowboy(radius: number): THREE.Group {
  const group = new THREE.Group();
  const felt = cloth(0x6b4423, 0.7, 0.03);
  const bandMat = cloth(0xc6a15a, 0.35, 0.55);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.22, radius * 1.28, radius * 0.05, 28), felt);
  brim.scale.set(1.05, 1, 1.22);
  addMesh(group, brim, 0, radius * 0.88, 0);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.46, 18, 12), felt);
  crown.scale.set(0.92, 0.78, 1.05);
  addMesh(group, crown, 0, radius * 1.08, 0);
  const pinch = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.22, 12, 8), felt);
  pinch.scale.set(1.1, 0.45, 0.7);
  addMesh(group, pinch, 0, radius * 1.28, 0);
  const band = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.42, radius * 0.04, 8, 20), bandMat);
  band.rotation.x = Math.PI / 2;
  addMesh(group, band, 0, radius * 0.98, 0);
  return group;
}

function createTopHat(radius: number): THREE.Group {
  const group = new THREE.Group();
  const silk = cloth(0x1c1c20, 0.38, 0.18);
  const bandMat = cloth(0x8b1e3f, 0.42, 0.12);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, radius * 0.05, 28), silk);
  addMesh(group, brim, 0, radius * 0.9, 0);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.42, radius * 0.44, radius * 0.72, 22), silk);
  addMesh(group, crown, 0, radius * 1.28, 0);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, radius * 0.04, 22), silk);
  addMesh(group, cap, 0, radius * 1.64, 0);
  const band = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.445, radius * 0.045, 8, 22), bandMat);
  band.rotation.x = Math.PI / 2;
  addMesh(group, band, 0, radius * 1.02, 0);
  return group;
}

function createCrown(radius: number): THREE.Group {
  const group = new THREE.Group();
  const gold = cloth(0xe0b84a, 0.28, 0.86);
  const jewel = cloth(0x2f6fed, 0.22, 0.2);
  const circlet = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.56, radius * 0.16, 20), gold);
  addMesh(group, circlet, 0, radius * 0.98, 0);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.11, radius * 0.32, 8), gold);
    addMesh(group, spike, Math.cos(angle) * radius * 0.46, radius * 1.2, Math.sin(angle) * radius * 0.46);
  }
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    addMesh(
      group,
      new THREE.Mesh(new THREE.SphereGeometry(radius * 0.055, 8, 6), jewel),
      Math.cos(angle) * radius * 0.54,
      radius * 0.98,
      Math.sin(angle) * radius * 0.54,
    );
  }
  return group;
}

const BUILDERS: Record<HatId, (radius: number) => THREE.Group> = {
  bandana: createBandana,
  straw: createStraw,
  cowboy: createCowboy,
  tophat: createTopHat,
  crown: createCrown,
};

export function createHat(id: HatId, radius: number): THREE.Group {
  const hat = BUILDERS[id](radius);
  hat.name = "hat";
  hat.userData.hatId = id;
  return hat;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else if (material) material.dispose();
  });
}

/** Visual only. Hats never add colliders or change physics. */
export function applyHat(armadillo: THREE.Group, hatId: HatId | null, radius: number): void {
  const existing = armadillo.getObjectByName("hat");
  if (existing) {
    armadillo.remove(existing);
    disposeObject(existing);
  }
  if (!hatId) return;
  armadillo.add(createHat(hatId, radius));
}
