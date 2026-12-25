import * as THREE from "three";
import type { LevelDefinition, Piece } from "./types";

/** Yaw 0 faces −Z, matching the original chase camera down the course. */
export const DEFAULT_HEADING = 0;

const CORNER_BLEND_M = 1.05;
const HEADING_FOLLOW = 6.4;
const HEADING_MAX_RATE = 5.2;
const TRAVEL_SPEED = 0.7;
const TRAVEL_ALIGN = 0.55;
const TRAVEL_NUDGE = 0.22;
const BOARD_TILT_FOLLOW = 10;
const BOARD_TILT_SCALE = 0.86;
const CAMERA_TILT_LIFT = 1.15;
const CAMERA_LOOK_AHEAD = 5.6;
const CAMERA_TURN_DROP = 1.7;
const CAMERA_TURN_PULL = 0.2;
const CAMERA_RIM_CLEARANCE = 2.4;
const CAMERA_LANE_SLACK = 2.4;
const CAMERA_MIN_DISTANCE = 4.6;
const CAMERA_AIR_DISTANCE = 0.58;
const CAMERA_AIR_DROP = 4.45;
const CAMERA_AIR_LOOK = 1.1;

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
    // Pieces are authored in ride order, including the pads that turn a corner.
    // Dropping a sideways step used to skip those pads and aim the camera down
    // a diagonal, so a real turn looked into the wall instead of the next lane.
    path.push(center);
  }
  const last = path[path.length - 1];
  if (Math.hypot(goal.x - last.x, goal.z - last.z) >= 0.35) path.push(goal);
  return path.length >= 2 ? path : [spawn, goal];
}

export function courseHeadingAt(path: PathPoint[], pos: { x: number; z: number }): number {
  const closest = closestOnPath(path, pos);
  const here = segmentHeading(path, closest.index);
  const nextIndex = closest.index + 1;
  if (nextIndex >= path.length - 1) return here;
  const end = path[nextIndex];
  const remaining = Math.hypot(end.x - closest.point.x, end.z - closest.point.z);
  // Hold the lane heading through the corner. Blending early aimed the camera
  // down the following lane while the ball was still crossing, and the view
  // slid off the deck.
  if (remaining > CORNER_BLEND_M) return here;
  const next = segmentHeading(path, nextIndex);
  const t = 1 - remaining / CORNER_BLEND_M;
  return wrapAngle(here + wrapAngle(next - here) * t);
}

/**
 * Sit behind the lane the ball is riding. A corner turns the course heading,
 * and the camera follows that turn. A sideways slide or a wall bounce must not
 * swing the view across the tray.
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
    const offCourse = wrapAngle(travel - course);
    if (Math.abs(offCourse) <= TRAVEL_ALIGN) {
      target = wrapAngle(course + offCourse * TRAVEL_NUDGE);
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
  path: PathPoint[] = [],
  airView = 0,
): void {
  const chase = chaseCamera(level);
  const forward = headingForward(yaw);
  const lift = Math.hypot(boardTilt.x, boardTilt.z) * CAMERA_TILT_LIFT;
  const turned = Math.abs(forward.x);
  const airborne = Math.max(0, Math.min(1, airView));
  const distance =
    chaseDistance(path, pos, yaw, chase.distance) *
    (1 - turned * CAMERA_TURN_PULL) *
    (1 - airborne * (1 - CAMERA_AIR_DISTANCE));
  // Stay behind the ball along the lane heading. A turned view sits a little
  // closer and lower so the ball stays in frame and the new lane stays ahead.
  // An airborne view drops and closes in so the ball, the gap, and the landing stay readable.
  camPos.set(pos.x - forward.x * distance, pos.y, pos.z - forward.z * distance);
  camPos.y = pos.y + chase.height + lift - turned * CAMERA_TURN_DROP - airborne * CAMERA_AIR_DROP;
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
  aimDownCourse(look, level, pos, yaw, path, airborne);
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

function laneRemaining(path: PathPoint[], hit: PathHit, yaw: number): number {
  let remaining = 0;
  let index = hit.index;
  let point = hit.point;
  while (index < path.length - 1) {
    const next = path[index + 1];
    const segYaw = segmentHeading(path, index);
    if (Math.abs(wrapAngle(segYaw - yaw)) > 0.6) break;
    remaining += Math.hypot(next.x - point.x, next.z - point.z);
    point = next;
    index += 1;
  }
  return remaining;
}

function segmentHeading(path: PathPoint[], index: number): number {
  const a = path[index];
  const b = path[Math.min(index + 1, path.length - 1)];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (Math.hypot(dx, dz) < 0.05) return DEFAULT_HEADING;
  return Math.atan2(dx, -dz);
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

function chaseDistance(
  path: PathPoint[],
  pos: { x: number; z: number },
  yaw: number,
  wanted: number,
): number {
  if (path.length < 2) return wanted;
  const hit = closestOnPath(path, pos);
  const lateral = laneLateral(path, hit, {
    x: pos.x - Math.sin(yaw) * wanted,
    z: pos.z + Math.cos(yaw) * wanted,
  });
  if (lateral <= CAMERA_LANE_SLACK) return wanted;
  let distance = wanted;
  while (distance > CAMERA_MIN_DISTANCE) {
    distance = Math.max(CAMERA_MIN_DISTANCE, distance - 0.35);
    const next = laneLateral(path, hit, {
      x: pos.x - Math.sin(yaw) * distance,
      z: pos.z + Math.cos(yaw) * distance,
    });
    if (next <= CAMERA_LANE_SLACK) return distance;
  }
  return CAMERA_MIN_DISTANCE;
}

function laneLateral(path: PathPoint[], hit: PathHit, point: { x: number; z: number }): number {
  const a = path[hit.index];
  const b = path[Math.min(hit.index + 1, path.length - 1)];
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const len = Math.hypot(abx, abz);
  if (len < 1e-4) return Math.hypot(point.x - hit.point.x, point.z - hit.point.z);
  return Math.abs((point.x - a.x) * abz - (point.z - a.z) * abx) / len;
}

function aimDownCourse(
  look: THREE.Vector3,
  level: LevelDefinition,
  pos: { x: number; y: number; z: number },
  yaw: number,
  path: PathPoint[],
  airView = 0,
): void {
  const forward = headingForward(yaw);
  const lookAhead = CAMERA_LOOK_AHEAD - Math.max(0, Math.min(1, airView)) * CAMERA_AIR_LOOK;
  let x = pos.x + forward.x * lookAhead;
  let z = pos.z + forward.z * lookAhead;
  if (path.length >= 2) {
    const hit = closestOnPath(path, pos);
    const remaining = laneRemaining(path, hit, yaw);
    // Look down the lane the camera is sitting behind. A straight run keeps
    // the full chase look. A short corner stops before the end wall and still
    // shows the pad that continues the path.
    const ahead = Math.min(lookAhead, Math.max(3.2, remaining + 1.6));
    x = pos.x + forward.x * ahead;
    z = pos.z + forward.z * ahead;
  }
  if (level.tray) {
    x = clamp(x, level.tray.minX + 0.55, level.tray.maxX - 0.55);
    z = clamp(z, level.tray.minZ + 0.55, level.tray.maxZ - 0.55);
  }
  look.set(x, pos.y + 0.42, z);
}
