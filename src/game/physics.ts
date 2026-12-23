import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";

/** Matches LEVELS.md. Visual armadillo uses the same radius. */
export const BALL_RADIUS = 0.34;
export const FIXED_DT = 1 / 60;

const BALL_FRICTION = 0.94;
const BALL_RESTITUTION = 0.015;
const BALL_DENSITY = 1.55;
const LINEAR_DAMPING = 0.035;
const ANGULAR_DAMPING = 0.07;
const CONTACT_SKIN = 0.006;
const TILT_GRAVITY_SCALE = 0.86;

export type SurfaceKind = "deck" | "wall" | "strip" | "ramp" | "loop" | "tightrope";

export function configureWorld(world: RAPIER.World): void {
  world.timestep = FIXED_DT;
  world.lengthUnit = 1;
  world.numSolverIterations = 8;
  world.numInternalPgsIterations = 2;
  world.maxCcdSubsteps = 4;
}

export function createArmadilloBody(
  world: RAPIER.World,
  spawn: { x: number; y: number; z: number },
): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setCcdEnabled(true)
      .setSoftCcdPrediction(BALL_RADIUS * 1.6)
      .setLinearDamping(LINEAR_DAMPING)
      .setAngularDamping(ANGULAR_DAMPING)
      .setCanSleep(false),
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.ball(BALL_RADIUS)
      .setFriction(BALL_FRICTION)
      .setRestitution(BALL_RESTITUTION)
      .setDensity(BALL_DENSITY)
      .setContactSkin(CONTACT_SKIN)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
    body,
  );
  collider.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
  return { body, collider };
}

/**
 * Phone tilt leans the gravity vector. Y stays with the active gravity zone so
 * inversions still work, while X/Z follow the tilt the player feels.
 */
export function applyTiltGravity(
  world: RAPIER.World,
  baseGravity: THREE.Vector3,
  tiltX: number,
  tiltZ: number,
  gravityMag: number,
): void {
  const lean = gravityMag * TILT_GRAVITY_SCALE;
  world.gravity.x = baseGravity.x + tiltX * lean;
  world.gravity.y = baseGravity.y;
  world.gravity.z = baseGravity.z + tiltZ * lean;
}

/** Cap speed in the plane perpendicular to gravity so jumps and falls keep their vertical speed. */
export function capPlanarSpeed(body: RAPIER.RigidBody, gravity: THREE.Vector3, maxSpeed: number): void {
  const vel = body.linvel();
  const velocity = new THREE.Vector3(vel.x, vel.y, vel.z);
  const up = gravity.lengthSq() > 1e-8 ? gravity.clone().normalize() : new THREE.Vector3(0, -1, 0);
  const vertical = up.multiplyScalar(velocity.dot(up));
  const planar = velocity.sub(vertical);
  if (planar.length() <= maxSpeed) return;
  planar.setLength(maxSpeed);
  const next = planar.add(vertical);
  body.setLinvel({ x: next.x, y: next.y, z: next.z }, true);
}

export function surfaceCollider(kind: SurfaceKind, size: [number, number, number]): RAPIER.ColliderDesc {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  const border = Math.min(0.028, hx * 0.28, hy * 0.28, hz * 0.28);
  // Walls stay sharp boxes so a tall rim keeps its full height and the ball cannot ride the rounded top out.
  const desc =
    kind !== "wall" && border > 0.006
      ? RAPIER.ColliderDesc.roundCuboid(hx - border, hy - border, hz - border, border)
      : RAPIER.ColliderDesc.cuboid(hx, hy, hz);
  return desc
    .setFriction(surfaceFriction(kind))
    .setRestitution(0)
    .setContactSkin(0.003)
    .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
    .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
}

export function tightropeCollider(length: number, radius: number): RAPIER.ColliderDesc {
  const halfHeight = Math.max(0.02, length / 2 - radius);
  return RAPIER.ColliderDesc.capsule(halfHeight, radius)
    .setFriction(0.82)
    .setRestitution(0)
    .setContactSkin(0.004)
    .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
    .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
}

export function tightropeRotation(yawDeg: number): THREE.Quaternion {
  return new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), (yawDeg * Math.PI) / 180)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
}

/** Orients a loop segment so its length follows the track and its width stays across the lane. */
export function loopSegmentRotation(midRad: number, yawDeg: number): THREE.Quaternion {
  const yaw = (yawDeg * Math.PI) / 180;
  const axis = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3(0, Math.sin(midRad), -Math.cos(midRad)).applyAxisAngle(axis, yaw).normalize();
  const xAxis = new THREE.Vector3(1, 0, 0).applyAxisAngle(axis, yaw);
  const yAxis = new THREE.Vector3().crossVectors(tangent, xAxis).normalize();
  xAxis.crossVectors(yAxis, tangent).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, tangent));
}

/**
 * Inner riding surface of a loop, in the loop body's local space.
 * 0 rad is the bottom; increasing angle climbs toward -Z before yaw.
 */
export function loopSurface(
  radius: number,
  width: number,
  thickness: number,
  startDeg: number,
  endDeg: number,
  segments: number,
  yawDeg: number,
): { vertices: Float32Array; indices: Uint32Array } {
  const steps = Math.max(segments, 24);
  const start = (startDeg * Math.PI) / 180;
  const span = ((endDeg - startDeg) * Math.PI) / 180;
  const inner = Math.max(0.05, radius - thickness / 2);
  const halfW = width / 2;
  const yaw = (yawDeg * Math.PI) / 180;
  const axis = new THREE.Vector3(0, 1, 0);
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const mid = start + (span * i) / steps;
    const center = new THREE.Vector3(0, -Math.cos(mid) * inner, -Math.sin(mid) * inner).applyAxisAngle(axis, yaw);
    const xAxis = new THREE.Vector3(1, 0, 0).applyAxisAngle(axis, yaw);
    const left = center.clone().addScaledVector(xAxis, -halfW);
    const right = center.clone().addScaledVector(xAxis, halfW);
    vertices.push(left.x, left.y, left.z, right.x, right.y, right.z);
    if (i < steps) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

/** Highest tray rim or course wall. The finish blast has to clear this. */
export function containmentTop(level: {
  tray?: { floorY: number; rimHeight: number };
  pieces: Array<{ type: string; position?: readonly number[]; size?: readonly number[] }>;
}): number {
  let top = Number.NEGATIVE_INFINITY;
  if (level.tray) top = Math.max(top, level.tray.floorY + level.tray.rimHeight);
  for (const piece of level.pieces) {
    if (piece.type !== "wall" || !piece.position || !piece.size) continue;
    top = Math.max(top, piece.position[1] + piece.size[1] / 2);
  }
  return top;
}

/** Launch hard enough to leave the tray and climb into the sky. */
export function skyLaunchSpeed(blast: number, gravity: number, floorY: number, rimTop: number): number {
  const targetApex = (Number.isFinite(rimTop) ? rimTop : floorY + 2) + 5.6;
  const rise = Math.max(6.4, targetApex - floorY);
  const needed = Math.sqrt(2 * Math.max(1, gravity) * rise);
  return Math.max(blast, needed);
}

function surfaceFriction(kind: SurfaceKind): number {
  if (kind === "tightrope") return 0.82;
  if (kind === "loop") return 0.98;
  if (kind === "ramp") return 0.9;
  if (kind === "strip") return 0.88;
  if (kind === "wall") return 0.55;
  return 0.9;
}
