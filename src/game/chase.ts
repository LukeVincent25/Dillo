import * as THREE from "three";
import type { LevelDefinition, Piece } from "./types";

/** Yaw 0 faces −Z, matching the original chase camera down the course. */
export const DEFAULT_HEADING = 0;

const LOOK_AHEAD_M = 1.7;
const HEADING_FOLLOW = 8.4;
const HEADING_MAX_RATE = 5.2;
const TRAVEL_BLEND = 0.22;
const TRAVEL_SPEED = 0.55;
const TRAVEL_AGREE = 0.55;
const BOARD_TILT_FOLLOW = 10;
const BOARD_TILT_SCALE = 0.48;
const CAMERA_TILT_LIFT = 4.4;
const CAMERA_LOOK_AHEAD = 4.2;
const CAMERA_MIN_DISTANCE = 4.2;
const CAMERA_SIDE_MARGIN = 1.1;
const CAMERA_MAX_LATERAL = 2.15;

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
  let distance = chase.distance;
  // A long chase plus a turned heading swings the camera across a narrow tray
  // and turns the view side-on. Shorten along the same heading so the camera
  // stays behind the ball and the new path still runs away from the lens.
  const lateral = Math.abs(forward.x) * distance;
  if (lateral > CAMERA_MAX_LATERAL && Math.abs(forward.x) > 0.04) {
    distance = Math.max(CAMERA_MIN_DISTANCE, CAMERA_MAX_LATERAL / Math.abs(forward.x));
  }
  camPos.set(pos.x - forward.x * distance, pos.y, pos.z - forward.z * distance);
  if (level.tray) {
    const minX = level.tray.minX - CAMERA_SIDE_MARGIN;
    const maxX = level.tray.maxX + CAMERA_SIDE_MARGIN;
    // Shorten along the heading instead of clamping X. A sideways clamp parks
    // the camera beside the ball and turns the chase into a side view.
    if ((camPos.x < minX || camPos.x > maxX) && Math.abs(forward.x) > 0.04) {
      const bound = camPos.x < minX ? minX : maxX;
      const shortened = (pos.x - bound) / forward.x;
      if (shortened >= CAMERA_MIN_DISTANCE) {
        distance = Math.min(distance, shortened);
        camPos.x = pos.x - forward.x * distance;
        camPos.z = pos.z - forward.z * distance;
      }
    }
  }
  const height = chase.height * (0.62 + 0.38 * (distance / chase.distance));
  camPos.y = pos.y + height + lift;
  if (level.tray) {
    const rimTop = level.tray.floorY + level.tray.rimHeight + 0.85;
    if (camPos.y < rimTop) camPos.y = rimTop;
  }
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
