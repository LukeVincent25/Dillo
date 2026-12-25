import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { MaterialKit } from "./materials";
import {
  loopSegmentRotation,
  loopSurface,
  surfaceCollider,
  tightropeCollider,
  tightropeRotation,
  type SurfaceKind,
} from "./physics";
import { buildMazeBox } from "./mazeBox";
import type { LevelDefinition, MaterialName, Piece, Vec3 } from "./types";

export type BuiltLevel = {
  group: THREE.Group;
  sensors: Map<number, SensorTag>;
  gravityZones: GravityZone[];
  boosts: BoostZone[];
  baseGravity: THREE.Vector3;
  mazeFloorY: number;
};

export type SensorTag =
  | { kind: "goal" }
  | { kind: "hazard" }
  | { kind: "boost"; id: number };

export type GravityZone = {
  min: THREE.Vector3;
  max: THREE.Vector3;
  gravity: THREE.Vector3;
};

export type BoostZone = {
  id: number;
  direction: THREE.Vector3;
  strength: number;
  armed: boolean;
};

const DEG = Math.PI / 180;
const METERS_PER_TILE = 1.05;

export function buildLevel(
  level: LevelDefinition,
  world: RAPIER.World,
  materials: MaterialKit,
): BuiltLevel {
  const group = new THREE.Group();
  group.name = "level";
  const sensors = new Map<number, SensorTag>();
  const gravityZones: GravityZone[] = [];
  const boosts: BoostZone[] = [];
  let boostId = 0;

  const gravityMag = level.tuning?.gravity ?? 18;
  const baseGravity = new THREE.Vector3(0, -gravityMag, 0);

  for (const piece of level.pieces) {
    addPiece(piece, world, group, materials, sensors, gravityZones, boosts, () => boostId++);
  }
  addGoal(level, world, group, materials, sensors);
  if (level.tray) addTray(level, world, group, materials);
  let mazeFloorY = level.tray?.floorY ?? level.killY;
  if (!level.tray) {
    const maze = buildMazeBox(level, world, materials);
    group.add(maze.group);
    mazeFloorY = maze.bounds.floorY;
  }

  return { group, sensors, gravityZones, boosts, baseGravity, mazeFloorY };
}

function addPiece(
  piece: Piece,
  world: RAPIER.World,
  group: THREE.Group,
  materials: MaterialKit,
  sensors: Map<number, SensorTag>,
  gravityZones: GravityZone[],
  boosts: BoostZone[],
  nextBoostId: () => number,
): void {
  switch (piece.type) {
    case "box":
    case "strip":
    case "wall":
      addBox(
        world,
        group,
        materials,
        piece.position,
        piece.size,
        piece.rotationDeg ?? [0, 0, 0],
        piece.material ?? defaultMaterial(piece.type),
        piece.type === "box" ? "deck" : piece.type,
      );
      break;
    case "ramp":
      addBox(
        world,
        group,
        materials,
        piece.position,
        piece.size,
        [piece.pitchDeg, piece.yawDeg ?? 0, 0],
        piece.material ?? "oak",
        "ramp",
      );
      break;
    case "tightrope":
      addTightrope(world, group, materials, piece.position, piece.length, piece.radius, piece.yawDeg ?? 0, piece.material ?? "steel");
      break;
    case "loop":
      addLoop(world, group, materials, piece);
      break;
    case "boost": {
      const id = nextBoostId();
      const mesh = boxMesh(piece.size, materials.boost);
      fitBoxUVs(mesh, piece.size);
      applyTransform(mesh, piece.position, [0, piece.yawDeg ?? 0, 0]);
      group.add(mesh);
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(piece.size[0] / 2, piece.size[1] / 2, piece.size[2] / 2)
          .setTranslation(piece.position[0], piece.position[1], piece.position[2])
          .setSensor(true)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      );
      sensors.set(collider.handle, { kind: "boost", id });
      const direction = new THREE.Vector3(...piece.direction).normalize();
      boosts.push({ id, direction, strength: piece.strength, armed: true });
      break;
    }
    case "gravity": {
      const half = new THREE.Vector3(piece.size[0] / 2, piece.size[1] / 2, piece.size[2] / 2);
      const center = new THREE.Vector3(...piece.position);
      gravityZones.push({
        min: center.clone().sub(half),
        max: center.clone().add(half),
        gravity: new THREE.Vector3(...piece.gravity),
      });
      break;
    }
    case "hazard":
      addHazard(world, group, materials, piece.position, piece.radius, piece.size, sensors);
      break;
    case "goal":
      break;
  }
}

function defaultMaterial(type: "box" | "strip" | "wall"): MaterialName {
  if (type === "wall") return "walnut";
  if (type === "strip") return "walnut";
  return "oak";
}

function addBox(
  world: RAPIER.World,
  group: THREE.Group,
  materials: MaterialKit,
  position: Vec3,
  size: Vec3,
  rotationDeg: Vec3,
  material: MaterialName,
  surface: SurfaceKind = "deck",
  collide = true,
  quaternion?: THREE.Quaternion,
): void {
  const mesh = boxMesh(size, materials.get(material));
  fitBoxUVs(mesh, size);
  const quat = quaternion ?? applyTransform(mesh, position, rotationDeg);
  if (quaternion) {
    mesh.position.set(...position);
    mesh.quaternion.copy(quaternion);
  }
  group.add(mesh);
  if (!collide) return;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setTranslation(position[0], position[1], position[2])
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }),
  );
  world.createCollider(surfaceCollider(surface, size), body);
}

function addTightrope(
  world: RAPIER.World,
  group: THREE.Group,
  materials: MaterialKit,
  position: Vec3,
  length: number,
  radius: number,
  yawDeg: number,
  material: MaterialName,
): void {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 16), materials.get(material));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const quat = tightropeRotation(yawDeg);
  mesh.position.set(...position);
  mesh.quaternion.copy(quat);
  group.add(mesh);
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setTranslation(position[0], position[1], position[2])
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }),
  );
  world.createCollider(tightropeCollider(length, radius), body);
}

function addLoop(
  world: RAPIER.World,
  group: THREE.Group,
  materials: MaterialKit,
  piece: Extract<Piece, { type: "loop" }>,
): void {
  const start = (piece.startDeg ?? 0) * DEG;
  const end = (piece.endDeg ?? 360) * DEG;
  const segments = piece.segments ?? 28;
  const thickness = piece.thickness ?? 0.22;
  const yawDeg = piece.yawDeg ?? 0;
  const yaw = yawDeg * DEG;
  const span = end - start;
  for (let i = 0; i < segments; i++) {
    const t0 = start + (span * i) / segments;
    const t1 = start + (span * (i + 1)) / segments;
    const mid = (t0 + t1) / 2;
    const chord = 2 * piece.radius * Math.sin(Math.abs(t1 - t0) / 2);
    // 0° is the bottom of the loop. Increasing angle climbs toward -Z, then over the top.
    const local = new THREE.Vector3(0, -Math.cos(mid) * piece.radius, -Math.sin(mid) * piece.radius);
    local.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const position: Vec3 = [
      piece.center[0] + local.x,
      piece.center[1] + local.y,
      piece.center[2] + local.z,
    ];
    addBox(
      world,
      group,
      materials,
      position,
      [piece.width, thickness, chord * 1.08],
      [0, 0, 0],
      piece.material ?? "steel",
      "loop",
      false,
      loopSegmentRotation(mid, yawDeg),
    );
  }

  const surface = loopSurface(
    piece.radius,
    piece.width,
    thickness,
    piece.startDeg ?? 0,
    piece.endDeg ?? 360,
    segments,
    yawDeg,
  );
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(piece.center[0], piece.center[1], piece.center[2]),
  );
  world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      surface.vertices,
      surface.indices,
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.MERGE_DUPLICATE_VERTICES,
    )
      .setFriction(0.92)
      .setRestitution(0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
    body,
  );
}

function addHazard(
  world: RAPIER.World,
  group: THREE.Group,
  materials: MaterialKit,
  position: Vec3,
  radius: number | undefined,
  size: Vec3 | undefined,
  sensors: Map<number, SensorTag>,
): void {
  let collider: RAPIER.Collider;
  if (radius && radius > 0) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 16), materials.hazardGlow);
    mesh.position.set(...position);
    mesh.castShadow = true;
    group.add(mesh);
    const light = new THREE.PointLight(0xff6a33, 1.4, 4.5);
    light.position.set(...position);
    group.add(light);
    collider = world.createCollider(
      RAPIER.ColliderDesc.ball(radius)
        .setTranslation(position[0], position[1], position[2])
        .setSensor(true)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
    );
  } else {
    const box = size ?? [0.6, 0.6, 0.6];
    const mesh = boxMesh(box, materials.hazardGlow);
    fitBoxUVs(mesh, box);
    mesh.position.set(...position);
    group.add(mesh);
    collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(box[0] / 2, box[1] / 2, box[2] / 2)
        .setTranslation(position[0], position[1], position[2])
        .setSensor(true)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
    );
  }
  sensors.set(collider.handle, { kind: "hazard" });
}

function addGoal(
  level: LevelDefinition,
  world: RAPIER.World,
  group: THREE.Group,
  materials: MaterialKit,
  sensors: Map<number, SensorTag>,
): void {
  const goal = level.goal;
  const depth = goal.depth ?? 1.15;
  const [x, surfaceY, z] = goal.position;
  const shaftWall = materials.tray.clone();
  shaftWall.side = THREE.DoubleSide;

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(goal.radius * 0.98, goal.radius * 0.9, depth, 36, 1, true),
    shaftWall,
  );
  shaft.position.set(x, surfaceY - depth / 2, z);
  shaft.receiveShadow = true;
  group.add(shaft);

  const bottom = new THREE.Mesh(new THREE.CircleGeometry(goal.radius * 0.92, 36), materials.hole);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.set(x, surfaceY - depth + 0.01, z);
  group.add(bottom);

  // Cover the square deck gap with the finish boards, cut by a round hole.
  if (level.id === 1) {
    const cap = holeCapGeometry(1.84, 2.28, 1.46, goal.radius);
    const capMesh = new THREE.Mesh(cap, materials.get("oak"));
    capMesh.position.set(x, surfaceY + 0.001, z);
    capMesh.receiveShadow = true;
    capMesh.castShadow = true;
    group.add(capMesh);
  }

  const floor = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(x, surfaceY - depth, z),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cylinder(0.04, goal.radius * 0.9).setFriction(0.8),
    floor,
  );

  // Shaft walls sit just outside the opening so the ball can drop in and stay centered for the blast.
  const shaftRadius = goal.radius + 0.05;
  const shaftHeight = Math.max(0.4, depth - 0.04);
  const shaftY = surfaceY - shaftHeight / 2;
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const px = x + Math.cos(angle) * (shaftRadius + 0.05);
    const pz = z + Math.sin(angle) * (shaftRadius + 0.05);
    const yaw = Math.PI / 2 - angle;
    const wall = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(px, shaftY, pz)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.05, shaftHeight / 2, 0.18).setFriction(0.2), wall);
  }

  const collider = world.createCollider(
    RAPIER.ColliderDesc.ball(goal.radius * 0.62)
      .setTranslation(x, surfaceY - Math.min(depth * 0.62, depth - 0.28), z)
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
  );
  sensors.set(collider.handle, { kind: "goal" });
}

function addTray(
  level: LevelDefinition,
  world: RAPIER.World,
  group: THREE.Group,
  materials: MaterialKit,
): void {
  const tray = level.tray;
  if (!tray) return;
  const width = tray.maxX - tray.minX;
  const depth = tray.maxZ - tray.minZ;
  const cx = (tray.minX + tray.maxX) / 2;
  const cz = (tray.minZ + tray.maxZ) / 2;
  const floorThickness = tray.thickness;
  const floorCenterY = tray.floorY - floorThickness / 2;

  addSolid(
    world,
    group,
    materials.get("oak"),
    [cx, floorCenterY, cz],
    [width + tray.thickness * 2, floorThickness, depth + tray.thickness * 2],
  );

  const rimY = tray.floorY + tray.rimHeight / 2;
  const outerW = width + tray.thickness * 2;
  addSolid(world, group, materials.get("walnut"), [cx, rimY, tray.maxZ + tray.thickness / 2], [outerW, tray.rimHeight, tray.thickness]);
  addSolid(world, group, materials.get("walnut"), [cx, rimY, tray.minZ - tray.thickness / 2], [outerW, tray.rimHeight, tray.thickness]);
  addSolid(world, group, materials.get("walnut"), [tray.minX - tray.thickness / 2, rimY, cz], [tray.thickness, tray.rimHeight, depth]);
  addSolid(world, group, materials.get("walnut"), [tray.maxX + tray.thickness / 2, rimY, cz], [tray.thickness, tray.rimHeight, depth]);

  const lipY = tray.floorY + tray.rimHeight + 0.03;
  addSolid(world, group, materials.get("oak"), [cx, lipY, tray.maxZ + tray.thickness / 2], [outerW + 0.06, 0.06, tray.thickness + 0.06], false);
  addSolid(world, group, materials.get("oak"), [cx, lipY, tray.minZ - tray.thickness / 2], [outerW + 0.06, 0.06, tray.thickness + 0.06], false);
  addSolid(world, group, materials.get("oak"), [tray.minX - tray.thickness / 2, lipY, cz], [tray.thickness + 0.06, 0.06, depth], false);
  addSolid(world, group, materials.get("oak"), [tray.maxX + tray.thickness / 2, lipY, cz], [tray.thickness + 0.06, 0.06, depth], false);

  for (const piece of level.pieces) {
    if (piece.type !== "box" && piece.type !== "strip" && piece.type !== "ramp") continue;
    if (!("size" in piece) || !piece.size) continue;
    const bottom = piece.position[1] - piece.size[1] / 2 - (piece.type === "ramp" ? 0.35 : 0);
    const height = bottom - tray.floorY;
    if (height < 0.08) continue;
    const plinthSize: Vec3 = [piece.size[0] * 0.92, height, piece.size[2] * 0.92];
    const plinth = boxMesh(plinthSize, materials.get("walnut"));
    fitBoxUVs(plinth, plinthSize);
    const yawDeg = piece.type === "ramp" ? piece.yawDeg ?? 0 : piece.rotationDeg?.[1] ?? 0;
    plinth.position.set(piece.position[0], tray.floorY + height / 2, piece.position[2]);
    plinth.rotation.y = yawDeg * DEG;
    group.add(plinth);
  }
}

function addSolid(
  world: RAPIER.World,
  group: THREE.Group,
  material: THREE.Material,
  position: Vec3,
  size: Vec3,
  collide = true,
): void {
  const mesh = boxMesh(size, material);
  fitBoxUVs(mesh, size);
  mesh.position.set(...position);
  group.add(mesh);
  if (!collide) return;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(position[0], position[1], position[2]));
  world.createCollider(RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setFriction(0.8), body);
}

function holeCapGeometry(halfX: number, front: number, back: number, radius: number): THREE.ExtrudeGeometry {
  // After the mesh is laid flat, shape +Y points toward world -Z.
  const shape = new THREE.Shape();
  shape.moveTo(-halfX, -front);
  shape.lineTo(halfX, -front);
  shape.lineTo(halfX, back);
  shape.lineTo(-halfX, back);
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.028, bevelEnabled: false, curveSegments: 32 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function addToyTable(level: LevelDefinition, group: THREE.Group, materials: MaterialKit): void {
  const tray = level.tray;
  const bounds = courseBounds(level);
  const width = tray ? tray.maxX - tray.minX + tray.thickness * 2 : bounds.maxX - bounds.minX + 0.4;
  const depth = tray ? tray.maxZ - tray.minZ + tray.thickness * 2 : bounds.maxZ - bounds.minZ + 0.4;
  const cx = tray ? (tray.minX + tray.maxX) / 2 : (bounds.minX + bounds.maxX) / 2;
  const cz = tray ? (tray.minZ + tray.maxZ) / 2 : (bounds.minZ + bounds.maxZ) / 2;
  const tableTop = tray ? tray.floorY - tray.thickness : bounds.minY - 0.22;
  const tableW = width + 1.5;
  const tableD = depth + 1.7;
  const tableThick = 0.1;

  const table = boxMesh([tableW, tableThick, tableD], materials.table);
  fitBoxUVs(table, [tableW, tableThick, tableD]);
  table.position.set(cx, tableTop - tableThick / 2, cz);
  group.add(table);

  const apron = boxMesh([tableW + 0.08, 0.16, tableD + 0.08], materials.table);
  fitBoxUVs(apron, [tableW + 0.08, 0.16, tableD + 0.08]);
  apron.position.set(cx, tableTop - tableThick - 0.08, cz);
  group.add(apron);

  const legH = 1.15;
  const legY = tableTop - tableThick - 0.16 - legH / 2;
  const insetX = tableW / 2 - 0.22;
  const insetZ = tableD / 2 - 0.22;
  for (const [lx, lz] of [
    [cx - insetX, cz - insetZ],
    [cx + insetX, cz - insetZ],
    [cx - insetX, cz + insetZ],
    [cx + insetX, cz + insetZ],
  ] as Array<[number, number]>) {
    const leg = boxMesh([0.12, legH, 0.12], materials.table);
    fitBoxUVs(leg, [0.12, legH, 0.12]);
    leg.position.set(lx, legY, lz);
    group.add(leg);
  }
}

function courseBounds(level: LevelDefinition): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  let minX = level.spawn[0];
  let maxX = level.spawn[0];
  let minY = level.spawn[1];
  let maxY = level.spawn[1];
  let minZ = level.spawn[2];
  let maxZ = level.spawn[2];
  const grow = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
    minX = Math.min(minX, x - rx);
    maxX = Math.max(maxX, x + rx);
    minY = Math.min(minY, y - ry);
    maxY = Math.max(maxY, y + ry);
    minZ = Math.min(minZ, z - rz);
    maxZ = Math.max(maxZ, z + rz);
  };
  grow(level.goal.position[0], level.goal.position[1], level.goal.position[2], level.goal.radius, 0.2, level.goal.radius);
  const growBox = (position: Vec3, size: Vec3, rotationDeg: Vec3) => {
    const quat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(rotationDeg[0] * DEG, rotationDeg[1] * DEG, rotationDeg[2] * DEG, "YXZ"),
    );
    const corner = new THREE.Vector3();
    for (const x of [-0.5, 0.5]) {
      for (const y of [-0.5, 0.5]) {
        for (const z of [-0.5, 0.5]) {
          corner.set(size[0] * x, size[1] * y, size[2] * z).applyQuaternion(quat);
          grow(position[0] + corner.x, position[1] + corner.y, position[2] + corner.z, 0, 0, 0);
        }
      }
    }
  };
  for (const piece of level.pieces) {
    switch (piece.type) {
      case "box":
      case "strip":
      case "wall":
        growBox(piece.position, piece.size, piece.rotationDeg ?? [0, 0, 0]);
        break;
      case "ramp":
        growBox(piece.position, piece.size, [piece.pitchDeg, piece.yawDeg ?? 0, 0]);
        break;
      case "boost":
      case "gravity":
        growBox(piece.position, piece.size, [0, piece.type === "boost" ? piece.yawDeg ?? 0 : 0, 0]);
        break;
      case "tightrope":
        growBox(piece.position, [piece.radius * 2, piece.radius * 2, piece.length], [90, piece.yawDeg ?? 0, 0]);
        break;
      case "loop":
        grow(
          piece.center[0],
          piece.center[1],
          piece.center[2],
          piece.width,
          piece.radius + (piece.thickness ?? 0.22),
          piece.radius + (piece.thickness ?? 0.22),
        );
        break;
      case "hazard": {
        if (piece.radius) grow(piece.position[0], piece.position[1], piece.position[2], piece.radius, piece.radius, piece.radius);
        else growBox(piece.position, piece.size ?? [0.6, 0.6, 0.6], [0, 0, 0]);
        break;
      }
      case "goal":
        break;
    }
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function boxMesh(size: Vec3, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function fitBoxUVs(mesh: THREE.Mesh, size: Vec3): void {
  const uv = mesh.geometry.getAttribute("uv");
  const faces: Array<[number, number]> = [
    [size[2], size[1]],
    [size[2], size[1]],
    [size[0], size[2]],
    [size[0], size[2]],
    [size[0], size[1]],
    [size[0], size[1]],
  ];
  for (let face = 0; face < 6; face++) {
    const [su, sv] = faces[face];
    for (let i = 0; i < 4; i++) {
      const index = face * 4 + i;
      uv.setXY(index, uv.getX(index) * (su / METERS_PER_TILE), uv.getY(index) * (sv / METERS_PER_TILE));
    }
  }
  uv.needsUpdate = true;
}

function applyTransform(mesh: THREE.Object3D, position: Vec3, rotationDeg: Vec3): THREE.Quaternion {
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rotationDeg[0] * DEG, rotationDeg[1] * DEG, rotationDeg[2] * DEG, "YXZ"),
  );
  mesh.position.set(...position);
  mesh.quaternion.copy(quat);
  return quat;
}
