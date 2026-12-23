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
import type { LevelDefinition, MaterialName, Piece, Vec3 } from "./types";

export type BuiltLevel = {
  group: THREE.Group;
  sensors: Map<number, SensorTag>;
  gravityZones: GravityZone[];
  boosts: BoostZone[];
  baseGravity: THREE.Vector3;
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

  return { group, sensors, gravityZones, boosts, baseGravity };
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
  const ring = new THREE.Mesh(new THREE.TorusGeometry(goal.radius * 0.78, 0.11, 14, 40), materials.goal);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(goal.position[0], goal.position[1] - 0.15, goal.position[2]);
  ring.castShadow = true;
  group.add(ring);
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(goal.radius * 0.55, goal.radius * 0.7, 0.08, 28),
    materials.goal,
  );
  bowl.position.set(goal.position[0], goal.position[1] - 0.28, goal.position[2]);
  bowl.receiveShadow = true;
  group.add(bowl);
  const collider = world.createCollider(
    RAPIER.ColliderDesc.ball(goal.radius)
      .setTranslation(goal.position[0], goal.position[1], goal.position[2])
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
  );
  sensors.set(collider.handle, { kind: "goal" });
}

function boxMesh(size: Vec3, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function applyTransform(mesh: THREE.Object3D, position: Vec3, rotationDeg: Vec3): THREE.Quaternion {
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rotationDeg[0] * DEG, rotationDeg[1] * DEG, rotationDeg[2] * DEG),
  );
  mesh.position.set(...position);
  mesh.quaternion.copy(quat);
  return quat;
}
