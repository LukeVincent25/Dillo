import * as THREE from "three";
import type { LevelDefinition, Piece } from "./types";

/** Yaw 0 faces −Z, matching the original chase camera down the course. */
export const DEFAULT_HEADING = 0;

const LOOK_AHEAD_M = 3.6;
const HEADING_FOLLOW = 3.1;
const HEADING_MAX_RATE = 2.2;
const TRAVEL_BLEND = 0.32;
const TRAVEL_SPEED = 0.7;
const TRAVEL_AGREE = 0.72;
const BOARD_TILT_FOLLOW = 10;
const BOARD_TILT_SCALE = 0.48;
const CAMERA_TILT_LIFT = 4.4;

export type ChaseView = { distance: number; height: number };

export type WorldTilt = { x: number; z: number };

export type PathPoint = { x: number; y: number; z: number };

export function chaseCamera(level: LevelDefinition): ChaseView {
  return {
    distance: level.camera?.distance ?? 5.1,
    height: level.camera?.height ?? 2.35,
  };
}

export function headingForward(yaw: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(Math.sin(yaw), 0, -Math.cos(yaw));
}

export function headingRight(yaw: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(Math.cos(yaw), 0, Math.sin(yaw));
}

/**
 * Phone/screen tilt stays in camera space. Forward tilt (negative z, from tip
 * b5589fa) still rolls the ball away from the camera after the chase view turns.
 */
export function tiltToWorld(tiltX: number, tiltZ: number, yaw: number): WorldTilt {
  const forward = headingForward(yaw);
  const right = headingRight(yaw);
  const alongForward = -tiltZ;
  return {
    x: tiltX * right.x + alongForward * forward.x,
    z: tiltX * right.z + alongForward * forward.z,
  };
}

export function wrapAngle(value: number): number {
  let angle = value;
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

export function buildCoursePath(level: LevelDefinition): PathPoint[] {
  const spawn = { x: level.spawn[0], y: level.spawn[1], z: level.spawn[2] };
  const goal = {
    x: level.goal.position[0],
    y: level.goal.position[1],
    z: level.goal.position[2],
  };
  const points: PathPoint[] = [spawn];
  for (const piece of level.pieces) {
    const center = rideCenter(piece);
    if (center) points.push(center);
  }
  points.push(goal);

  const dirX = goal.x - spawn.x;
  const dirZ = goal.z - spawn.z;
  const span = Math.hypot(dirX, dirZ) || 1;
  points.sort((a, b) => progress(a, spawn, dirX, dirZ, span) - progress(b, spawn, dirX, dirZ, span));

  const path: PathPoint[] = [];
  for (const point of points) {
    const prev = path[path.length - 1];
    if (prev && Math.hypot(point.x - prev.x, point.z - prev.z) < 0.35) continue;
    path.push(point);
  }
  return path.length >= 2 ? path : [spawn, goal];
}

export function courseHeadingAt(path: PathPoint[], pos: { x: number; z: number }): number {
  const ahead = lookAhead(path, pos, LOOK_AHEAD_M);
  const dx = ahead.x - pos.x;
  const dz = ahead.z - pos.z;
  if (Math.hypot(dx, dz) < 0.2) return DEFAULT_HEADING;
  return Math.atan2(dx, -dz);
}

/**
 * Face the course ahead so turns stay readable. Blend in ball travel only when
 * it agrees with the course, so a sideways correction does not swing the camera
 * into a tray wall.
 */
export function updateChaseHeading(
  yaw: number,
  path: PathPoint[],
  pos: { x: number; z: number },
  velX: number,
  velZ: number,
  dt: number,
): number {
  let target = courseHeadingAt(path, pos);
  const speed = Math.hypot(velX, velZ);
  if (speed >= TRAVEL_SPEED) {
    const travel = Math.atan2(velX, -velZ);
    if (Math.abs(wrapAngle(travel - target)) <= TRAVEL_AGREE) {
      target = wrapAngle(target + wrapAngle(travel - target) * TRAVEL_BLEND);
    }
  }
  const delta = wrapAngle(target - yaw);
  const follow = 1 - Math.exp(-HEADING_FOLLOW * dt);
  const step = clamp(delta * follow, -HEADING_MAX_RATE * dt, HEADING_MAX_RATE * dt);
  return wrapAngle(yaw + step);
}

export function placeChaseCamera(
  camPos: THREE.Vector3,
  look: THREE.Vector3,
  level: LevelDefinition,
  pos: { x: number; y: number; z: number },
  yaw: number,
  boardTilt: { x: number; z: number } = { x: 0, z: 0 },
): void {
  const chase = chaseCamera(level);
  const forward = headingForward(yaw);
  const lift = Math.hypot(boardTilt.x, boardTilt.z) * CAMERA_TILT_LIFT;
  camPos.set(
    pos.x - forward.x * chase.distance,
    pos.y + chase.height + lift,
    pos.z - forward.z * chase.distance,
  );
  if (level.tray) {
    // Stay over the tray width so a turned heading does not park the camera
    // outside a side wall. Leave Z free: the spawn chase sits behind the near rim.
    const inset = 0.45;
    camPos.x = clamp(camPos.x, level.tray.minX + inset, level.tray.maxX - inset);
    const rimTop = level.tray.floorY + level.tray.rimHeight + 0.85;
    if (camPos.y < rimTop) camPos.y = rimTop;
  }
  look.set(pos.x + forward.x * 2.4, pos.y + 0.2, pos.z + forward.z * 2.4);
}

export function boardTiltTarget(worldTilt: WorldTilt, tiltDegrees: number): { x: number; z: number } {
  const max = ((tiltDegrees * Math.PI) / 180) * BOARD_TILT_SCALE;
  return {
    x: worldTilt.z * max,
    z: -worldTilt.x * max,
  };
}

export function smoothBoardTilt(
  current: { x: number; z: number },
  target: { x: number; z: number },
  dt: number,
): { x: number; z: number } {
  const follow = 1 - Math.exp(-BOARD_TILT_FOLLOW * dt);
  return {
    x: current.x + (target.x - current.x) * follow,
    z: current.z + (target.z - current.z) * follow,
  };
}

export function applyBoardVisualTilt(
  boardRoot: THREE.Group,
  boardInner: THREE.Group,
  pivot: THREE.Vector3,
  tilt: { x: number; z: number },
): void {
  boardRoot.position.copy(pivot);
  boardRoot.rotation.set(tilt.x, 0, tilt.z);
  boardInner.position.set(-pivot.x, -pivot.y, -pivot.z);
}

function rideCenter(piece: Piece): PathPoint | null {
  if (piece.type === "wall" || piece.type === "hazard" || piece.type === "boost" || piece.type === "gravity") {
    return null;
  }
  if (piece.type === "loop") {
    return { x: piece.center[0], y: piece.center[1], z: piece.center[2] };
  }
  if (piece.type === "goal") return null;
  return { x: piece.position[0], y: piece.position[1], z: piece.position[2] };
}

function progress(point: PathPoint, spawn: PathPoint, dirX: number, dirZ: number, span: number): number {
  return ((point.x - spawn.x) * dirX + (point.z - spawn.z) * dirZ) / span;
}

function lookAhead(path: PathPoint[], pos: { x: number; z: number }, meters: number): PathPoint {
  let nearest = 0;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < path.length; i++) {
    const dist = Math.hypot(path[i].x - pos.x, path[i].z - pos.z);
    if (dist < best) {
      best = dist;
      nearest = i;
    }
  }
  let traveled = 0;
  let index = nearest;
  while (index < path.length - 1 && traveled < meters) {
    const next = path[index + 1];
    traveled += Math.hypot(next.x - path[index].x, next.z - path[index].z);
    index += 1;
  }
  return path[index];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
