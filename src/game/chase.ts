import * as THREE from "three";
import type { LevelDefinition, Piece } from "./types";

/** Yaw 0 faces −Z, matching the original chase camera down the course. */
export const DEFAULT_HEADING = 0;

const LOOK_AHEAD_M = 2.8;
const HEADING_FOLLOW = 7.4;
const HEADING_MAX_RATE = 6.4;
const TRAVEL_SPEED = 0.7;
const TRAVEL_COURSE_KEEP = 0.16;
const BOARD_TILT_FOLLOW = 10;
const BOARD_TILT_SCALE = 0.48;
const CAMERA_TILT_LIFT = 4.4;
const CAMERA_LOOK_AHEAD = 5.2;
const CAMERA_TURN_LIFT = 0.35;
const CAMERA_RIM_CLEARANCE = 2.4;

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
  // Level pieces are authored in course order. Keep that order so a switchback
  // can reverse instead of being flattened onto the spawn-to-goal line.
  const path: PathPoint[] = [spawn];
  for (const piece of level.pieces) {
    const center = rideCenter(piece);
    if (!center) continue;
    if (Math.hypot(center.x - goal.x, center.z - goal.z) < 3.1) continue;
    const prev = path[path.length - 1];
    if (Math.hypot(center.x - prev.x, center.z - prev.z) < 0.35) continue;
    // Twin lanes sit beside each other. Linking them would invent a sideways
    // hop the ball never rides. A lane that continues across the tray is kept.
    if (path.length >= 2 && sitsBesideLane(path, center)) continue;
    path.push(center);
  }
  const last = path[path.length - 1];
  if (Math.hypot(goal.x - last.x, goal.z - last.z) >= 0.35) path.push(goal);
  return path.length >= 2 ? path : [spawn, goal];
}

export function courseHeadingAt(path: PathPoint[], pos: { x: number; z: number }): number {
  const closest = closestOnPath(path, pos);
  const ahead = pointAlongPath(path, closest, LOOK_AHEAD_M);
  // Face the course tangent ahead. Aiming from the ball toward that point
  // swings the camera sideways whenever the ball drifts off the centerline.
  const dx = ahead.x - closest.point.x;
  const dz = ahead.z - closest.point.z;
  if (Math.hypot(dx, dz) < 0.05) return DEFAULT_HEADING;
  return Math.atan2(dx, -dz);
}

/**
 * Sit behind the direction of travel. A right-angle corner swings the heading
 * by about a quarter turn. The course tangent is only a light guide, and the
 * fallback when the ball is slow.
 */
export function updateChaseHeading(
  yaw: number,
  path: PathPoint[],
  pos: { x: number; z: number },
  velX: number,
  velZ: number,
  dt: number,
): number {
  const course = courseHeadingAt(path, pos);
  let target = course;
  const speed = Math.hypot(velX, velZ);
  if (speed >= TRAVEL_SPEED) {
    const travel = Math.atan2(velX, -velZ);
    target = wrapAngle(travel + wrapAngle(course - travel) * TRAVEL_COURSE_KEEP);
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
  // Stay a full chase behind the ball along the lane heading. If that point
  // lands past the side rim, keep the camera outside and look over the wall.
  camPos.set(
    pos.x - forward.x * chase.distance,
    pos.y,
    pos.z - forward.z * chase.distance,
  );
  const turnLift = Math.abs(forward.x) * CAMERA_TURN_LIFT;
  camPos.y = pos.y + chase.height + lift + turnLift;
  if (level.tray) {
    const rimTop = level.tray.floorY + level.tray.rimHeight;
    const outside =
      camPos.x < level.tray.minX ||
      camPos.x > level.tray.maxX ||
      camPos.z < level.tray.minZ ||
      camPos.z > level.tray.maxZ;
    const clearance = outside ? CAMERA_RIM_CLEARANCE : 0.85;
    if (camPos.y < rimTop + clearance) camPos.y = rimTop + clearance;
  }
  // Look down the same heading the camera sits behind, so the lane stays
  // ahead of the ball the way the start view looks down the opening lane.
  look.set(
    pos.x + forward.x * CAMERA_LOOK_AHEAD,
    pos.y + 0.2,
    pos.z + forward.z * CAMERA_LOOK_AHEAD,
  );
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

function sitsBesideLane(path: PathPoint[], center: PathPoint): boolean {
  const prev = path[path.length - 1];
  const before = path[path.length - 2];
  const travelX = prev.x - before.x;
  const travelZ = prev.z - before.z;
  const travel = Math.hypot(travelX, travelZ);
  if (travel < 0.05) return false;
  const dx = center.x - prev.x;
  const dz = center.z - prev.z;
  const along = (dx * travelX + dz * travelZ) / travel;
  const side = Math.abs(dx * travelZ - dz * travelX) / travel;
  return along < 0.45 && side > 0.8;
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

type PathHit = { index: number; t: number; point: PathPoint };

function closestOnPath(path: PathPoint[], pos: { x: number; z: number }): PathHit {
  let best: PathHit = { index: 0, t: 0, point: path[0] };
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    const t = len2 > 1e-6 ? clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / len2, 0, 1) : 0;
    const point = { x: a.x + abx * t, y: a.y + (b.y - a.y) * t, z: a.z + abz * t };
    const dist = Math.hypot(point.x - pos.x, point.z - pos.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = { index: i, t, point };
    }
  }
  return best;
}

function pointAlongPath(path: PathPoint[], hit: PathHit, meters: number): PathPoint {
  let remaining = meters;
  let index = hit.index;
  let point = hit.point;
  while (index < path.length - 1 && remaining > 0) {
    const next = path[index + 1];
    const seg = Math.hypot(next.x - point.x, next.z - point.z);
    if (seg <= remaining) {
      remaining -= seg;
      point = next;
      index += 1;
      continue;
    }
    const u = seg > 1e-6 ? remaining / seg : 0;
    return {
      x: point.x + (next.x - point.x) * u,
      y: point.y + (next.y - point.y) * u,
      z: point.z + (next.z - point.z) * u,
    };
  }
  return path[path.length - 1];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
