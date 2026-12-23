import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { MaterialKit } from "./materials";
import type { LevelDefinition, Piece, Vec3 } from "./types";

export type MazeBoxBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  floorY: number;
  rimTop: number;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
};

export type BuiltMazeBox = {
  group: THREE.Group;
  bounds: MazeBoxBounds;
};

const RIM = 0.26;
const PAD = 0.92;
const FLOOR_THICK = 0.34;
const FOOT = 0.16;

export function measureCourse(level: LevelDefinition): MazeBoxBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const include = (x: number, y: number, z: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  };

  include(level.spawn[0], level.spawn[1], level.spawn[2]);
  include(level.goal.position[0], level.goal.position[1], level.goal.position[2]);
  for (const piece of level.pieces) expandPiece(piece, include);

  minX -= PAD;
  maxX += PAD;
  minZ -= PAD;
  maxZ += PAD;

  const floorY = minY - 0.62;
  const rimTop = Math.max(floorY + 1.22, maxY + 0.42);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    minY,
    maxY,
    floorY,
    rimTop,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

export function buildMazeBox(
  level: LevelDefinition,
  world: RAPIER.World,
  materials: MaterialKit,
): BuiltMazeBox {
  const bounds = measureCourse(level);
  const group = new THREE.Group();
  group.name = "maze-box";

  const floorTop = bounds.floorY;
  const floorCenterY = floorTop - FLOOR_THICK / 2;
  addSolid(
    world,
    group,
    materials.get("oak"),
    [bounds.centerX, floorCenterY, bounds.centerZ],
    [bounds.width, FLOOR_THICK, bounds.depth],
  );

  const rimHeight = bounds.rimTop - floorTop;
  const rimY = floorTop + rimHeight / 2;
  const outerD = bounds.depth + RIM * 2;

  addSolid(world, group, materials.tray, [bounds.minX - RIM / 2, rimY, bounds.centerZ], [RIM, rimHeight, outerD]);
  addSolid(world, group, materials.tray, [bounds.maxX + RIM / 2, rimY, bounds.centerZ], [RIM, rimHeight, outerD]);
  addSolid(world, group, materials.tray, [bounds.centerX, rimY, bounds.maxZ + RIM / 2], [bounds.width, rimHeight, RIM]);
  addSolid(world, group, materials.tray, [bounds.centerX, rimY, bounds.minZ - RIM / 2], [bounds.width, rimHeight, RIM]);

  addLip(group, materials, bounds, rimHeight);
  addJoinery(group, materials, bounds, rimHeight);
  addFeet(group, materials, bounds);
  addNameplate(group, materials, bounds);
  addTable(group, materials, bounds);

  return { group, bounds };
}

function expandPiece(piece: Piece, include: (x: number, y: number, z: number) => void): void {
  if (piece.type === "loop") {
    const [x, y, z] = piece.center;
    include(x - piece.width / 2, y - piece.radius, z - piece.radius);
    include(x + piece.width / 2, y + piece.radius, z + piece.radius);
    return;
  }
  if (piece.type === "tightrope") {
    const yaw = ((piece.yawDeg ?? 0) * Math.PI) / 180;
    const hx = Math.abs(Math.sin(yaw)) * (piece.length / 2) + piece.radius;
    const hz = Math.abs(Math.cos(yaw)) * (piece.length / 2) + piece.radius;
    include(piece.position[0] - hx, piece.position[1] - piece.radius, piece.position[2] - hz);
    include(piece.position[0] + hx, piece.position[1] + piece.radius, piece.position[2] + hz);
    return;
  }
  if (piece.type === "hazard") {
    const radius = piece.radius ?? 0.3;
    const size = piece.size;
    if (size) {
      include(piece.position[0] - size[0] / 2, piece.position[1] - size[1] / 2, piece.position[2] - size[2] / 2);
      include(piece.position[0] + size[0] / 2, piece.position[1] + size[1] / 2, piece.position[2] + size[2] / 2);
    } else {
      include(piece.position[0] - radius, piece.position[1] - radius, piece.position[2] - radius);
      include(piece.position[0] + radius, piece.position[1] + radius, piece.position[2] + radius);
    }
    return;
  }
  if (!("position" in piece) || !("size" in piece) || !piece.size) return;
  const [x, y, z] = piece.position;
  const [sx, sy, sz] = piece.size;
  include(x - sx / 2, y - sy / 2, z - sz / 2);
  include(x + sx / 2, y + sy / 2, z + sz / 2);
}

function addSolid(
  world: RAPIER.World,
  group: THREE.Group,
  material: THREE.Material,
  position: Vec3,
  size: Vec3,
): void {
  const mesh = woodMesh(size, material);
  mesh.position.set(...position);
  group.add(mesh);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...position));
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setFriction(0.9).setRestitution(0.04),
    body,
  );
}

function addLip(group: THREE.Group, materials: MaterialKit, bounds: MazeBoxBounds, rimHeight: number): void {
  const y = bounds.floorY + rimHeight - 0.035;
  const lip = 0.07;
  const outerW = bounds.width + RIM * 2;
  const outerD = bounds.depth + RIM * 2;
  const pieces: { pos: Vec3; size: Vec3 }[] = [
    { pos: [bounds.minX - RIM / 2, y, bounds.centerZ], size: [RIM + 0.04, lip, outerD + 0.04] },
    { pos: [bounds.maxX + RIM / 2, y, bounds.centerZ], size: [RIM + 0.04, lip, outerD + 0.04] },
    { pos: [bounds.centerX, y, bounds.maxZ + RIM / 2], size: [bounds.width, lip, RIM + 0.04] },
    { pos: [bounds.centerX, y, bounds.minZ - RIM / 2], size: [bounds.width, lip, RIM + 0.04] },
  ];
  for (const piece of pieces) {
    const mesh = woodMesh(piece.size, materials.get("oak"));
    mesh.position.set(...piece.pos);
    group.add(mesh);
  }
}

function addJoinery(group: THREE.Group, materials: MaterialKit, bounds: MazeBoxBounds, rimHeight: number): void {
  const corners: [number, number][] = [
    [bounds.minX - RIM / 2, bounds.minZ - RIM / 2],
    [bounds.minX - RIM / 2, bounds.maxZ + RIM / 2],
    [bounds.maxX + RIM / 2, bounds.minZ - RIM / 2],
    [bounds.maxX + RIM / 2, bounds.maxZ + RIM / 2],
  ];
  const postH = rimHeight + 0.08;
  const postY = bounds.floorY + postH / 2;
  for (const [x, z] of corners) {
    const post = woodMesh([RIM + 0.08, postH, RIM + 0.08], materials.post);
    post.position.set(x, postY, z);
    group.add(post);

    const fingers = 5;
    for (let i = 0; i < fingers; i++) {
      if (i % 2 === 1) continue;
      const t = (i + 0.5) / fingers;
      const finger = woodMesh([0.09, postH / fingers - 0.02, RIM + 0.12], materials.get("oak"));
      finger.position.set(x, bounds.floorY + t * postH, z);
      group.add(finger);
    }

    for (const oy of [0.18, rimHeight - 0.16]) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), materials.goal);
      screw.rotation.x = Math.PI / 2;
      screw.position.set(x, bounds.floorY + oy, z + (z > bounds.centerZ ? 0.16 : -0.16));
      screw.castShadow = true;
      group.add(screw);
    }
  }
}

function addFeet(group: THREE.Group, materials: MaterialKit, bounds: MazeBoxBounds): void {
  const y = bounds.floorY - FLOOR_THICK - FOOT / 2;
  const inset = 0.28;
  const spots: [number, number][] = [
    [bounds.minX + inset, bounds.minZ + inset],
    [bounds.minX + inset, bounds.maxZ - inset],
    [bounds.maxX - inset, bounds.minZ + inset],
    [bounds.maxX - inset, bounds.maxZ - inset],
  ];
  for (const [x, z] of spots) {
    const foot = woodMesh([0.34, FOOT, 0.34], materials.tray);
    foot.position.set(x, y, z);
    group.add(foot);
  }
}

function addNameplate(group: THREE.Group, materials: MaterialKit, bounds: MazeBoxBounds): void {
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 0.04), materials.goal);
  plate.position.set(bounds.centerX, bounds.floorY + 0.28, bounds.maxZ + RIM + 0.03);
  plate.castShadow = true;
  group.add(plate);
}

function addTable(group: THREE.Group, materials: MaterialKit, bounds: MazeBoxBounds): void {
  const tableY = bounds.floorY - FLOOR_THICK - FOOT - 0.08;
  const tableW = Math.max(bounds.width + 14, 18);
  const tableD = Math.max(bounds.depth + 14, 22);
  const table = woodMesh([tableW, 0.18, tableD], materials.table);
  table.position.set(bounds.centerX, tableY, bounds.centerZ);
  group.add(table);

  const apron = woodMesh([tableW - 0.4, 0.32, tableD - 0.4], materials.tray);
  apron.position.set(bounds.centerX, tableY - 0.22, bounds.centerZ);
  group.add(apron);
}

function woodMesh(size: Vec3, material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  scaleBoxUvs(geometry, size);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function scaleBoxUvs(geometry: THREE.BoxGeometry, size: Vec3): void {
  const uv = geometry.getAttribute("uv");
  const scale = 0.55;
  const faceScale: [number, number][] = [
    [size[2] * scale, size[1] * scale],
    [size[2] * scale, size[1] * scale],
    [size[0] * scale, size[2] * scale],
    [size[0] * scale, size[2] * scale],
    [size[0] * scale, size[1] * scale],
    [size[0] * scale, size[1] * scale],
  ];
  for (let face = 0; face < 6; face++) {
    const [su, sv] = faceScale[face];
    for (let i = 0; i < 4; i++) {
      const index = face * 4 + i;
      uv.setXY(index, uv.getX(index) * su, uv.getY(index) * sv);
    }
  }
  uv.needsUpdate = true;
}
