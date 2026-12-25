import { readdir, readFile } from "node:fs/promises";

const types = new Set(["box", "strip", "wall", "ramp", "tightrope", "loop", "boost", "gravity", "hazard", "goal"]);
const BALL_DIAMETER = 0.68;

function fail(message) {
  console.error(message);
  process.exit(1);
}

const files = (await readdir("src/levels")).filter((name) => /^level-\d+\.json$/.test(name)).sort();
if (files.length !== 30) fail(`expected 30 level files, found ${files.length}`);

let previousLength = 0;
let previousSpeed = 0;

for (const file of files) {
  const level = JSON.parse(await readFile(`src/levels/${file}`, "utf8"));
  const expectedId = Number(file.slice(6, 8));
  if (level.id !== expectedId) fail(`${file} must use id ${expectedId}`);
  if (level.timeLimitSec !== 120) fail(`level ${level.id} time limit must be 120 seconds`);
  if (level.lives !== 3) fail(`level ${level.id} must start with 3 lives`);
  if (!level.goal || level.goal.type !== "goal" || level.goal.shape !== "hole") {
    fail(`level ${level.id} goal must be a hole`);
  }
  if (!(level.goal.radius > 0.36)) fail(`level ${level.id} hole radius must be wider than the armadillo`);
  if (!(level.goal.blast > 0)) fail(`level ${level.id} hole needs a blast`);
  if (!level.tray || !(level.tray.rimHeight > BALL_DIAMETER) || !(level.tray.thickness > 0)) {
    fail(`level ${level.id} needs a wooden tray`);
  }
  if (!Array.isArray(level.pieces) || level.pieces.length < 4) fail(`level ${level.id} needs a course`);
  let walls = 0;
  let open = 0;
  for (const piece of level.pieces) {
    if (!types.has(piece.type)) fail(`level ${level.id} has unknown piece ${piece.type}`);
    if (piece.type === "wall") {
      walls++;
      if (!(piece.size?.[1] >= BALL_DIAMETER)) fail(`level ${level.id} has a wall shorter than the ball`);
    }
    if (piece.type === "strip" || piece.type === "tightrope") open++;
    if ((piece.type === "box" || piece.type === "strip") && piece.size?.[0] <= 2.35) open++;
  }
  if (walls < 2) fail(`level ${level.id} needs safe walls`);
  if (open < 1) fail(`level ${level.id} needs an open section the ball can fall from`);
  const length = level.spawn[2] - level.goal.position[2];
  if (!(length > previousLength)) fail(`level ${level.id} is not longer than the previous level`);
  const speed = level.tuning?.maxSpeed ?? 0;
  if (!(speed > previousSpeed)) fail(`level ${level.id} is not faster than the previous level`);
  previousLength = length;
  previousSpeed = speed;
  const spawn = level.spawn;
  const distance = level.camera?.distance ?? 5.1;
  const height = level.camera?.height ?? 2.35;
  const camY = spawn[1] + height;
  const camZ = spawn[2] + distance;
  const rimTop = level.tray.floorY + level.tray.rimHeight + 0.06;
  const rimZ = level.tray.maxZ + level.tray.thickness / 2;
  const ballBottom = spawn[1] - 0.34;
  const sight = camY + (ballBottom - camY) * ((rimZ - camZ) / (spawn[2] - camZ));
  if (!(sight > rimTop + 0.45)) fail(`level ${level.id} start view is blocked by the near rim`);
  if (level.pieces.some((piece) => piece.type === "wall" && piece.size?.[0] > 2 && piece.position?.[2] > spawn[2])) {
    fail(`level ${level.id} has a rail behind the spawn that can hide the ball`);
  }
  if (level.id === 1) {
    const hasRamp = level.pieces.some((piece) => piece.type === "ramp");
    const hasStrip = level.pieces.some((piece) => piece.type === "strip");
    if (!hasRamp || !hasStrip) fail("level 1 should include a ramp and a narrow strip");
  }
  const flatGap = findFlatGap(level);
  if (flatGap) fail(`level ${level.id} has a bare gap between flat planks at ${flatGap}`);
  const bareJump = findBareJump(level);
  if (bareJump) fail(`level ${level.id} has an invalid jump: ${bareJump}`);
}

function findFlatGap(level) {
  const solids = level.pieces.filter((piece) => piece.type === "box" || piece.type === "strip" || piece.type === "ramp" || piece.type === "tightrope" || piece.type === "loop");
  const flats = solids.filter((piece) => {
    if (piece.type !== "box" && piece.type !== "strip") return false;
    const rot = piece.rotationDeg ?? [0, 0, 0];
    if (Math.abs(rot[0]) > 1 || Math.abs(rot[2]) > 1) return false;
    return Math.abs(piece.size[0] - piece.size[2]) > 0.25;
  });
  for (let i = 0; i < flats.length; i++) {
    for (let j = i + 1; j < flats.length; j++) {
      const a = flats[i];
      const b = flats[j];
      const yawA = yawOf(a);
      const yawB = yawOf(b);
      if (yawA !== yawB) continue;
      const topA = a.position[1] + a.size[1] / 2;
      const topB = b.position[1] + b.size[1] / 2;
      if (Math.abs(topA - topB) > 0.18) continue;
      const alongX = yawA === 90;
      // size[0] is width and size[2] is length in local space, including yawed decks.
      const halfAlongA = a.size[2] / 2;
      const halfAlongB = b.size[2] / 2;
      const halfSideA = a.size[0] / 2;
      const halfSideB = b.size[0] / 2;
      const sideDelta = alongX ? Math.abs(a.position[2] - b.position[2]) : Math.abs(a.position[0] - b.position[0]);
      if (sideDelta > Math.min(halfSideA, halfSideB) * 0.55) continue;
      const alongDelta = alongX ? Math.abs(a.position[0] - b.position[0]) : Math.abs(a.position[2] - b.position[2]);
      const gap = alongDelta - halfAlongA - halfAlongB;
      if (!(gap > 0.28 && gap < 6.4)) continue;
      const aAlong = alongX ? a.position[0] : a.position[2];
      const bAlong = alongX ? b.position[0] : b.position[2];
      const dir = Math.sign(bAlong - aAlong) || 1;
      const gapStart = aAlong + dir * halfAlongA;
      const gapEnd = bAlong - dir * halfAlongB;
      const side = alongX ? (a.position[2] + b.position[2]) / 2 : (a.position[0] + b.position[0]) / 2;
      const samples = [0.25, 0.5, 0.75].map((t) => {
        const along = gapStart + (gapEnd - gapStart) * t;
        return alongX ? [along, side] : [side, along];
      });
      const mid = samples[1];
      if (Math.hypot(mid[0] - level.goal.position[0], mid[1] - level.goal.position[2]) < level.goal.radius + 0.45) {
        continue;
      }
      const bridged = samples.some(([x, z]) =>
        solids.some((piece) => piece !== a && piece !== b && coversPoint(piece, x, z)),
      );
      if (!bridged) return `${gap.toFixed(2)}m near [${mid[0].toFixed(1)}, ${mid[1].toFixed(1)}]`;
    }
  }
  return null;
}

function yawOf(piece) {
  const yaw = piece.rotationDeg?.[1] ?? piece.yawDeg ?? 0;
  const wrapped = ((yaw % 180) + 180) % 180;
  return wrapped > 45 && wrapped < 135 ? 90 : 0;
}

function findBareJump(level) {
  const path = level.pieces.filter((piece) => piece.type === "box" || piece.type === "strip" || piece.type === "ramp" || piece.type === "tightrope" || piece.type === "loop");
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (piecesTouch(a, b)) continue;
    const gap = openGap(a, b);
    if (!gap) continue;
    const nearGoal = [gap.mid, ...gap.samples].some(([x, z]) =>
      Math.hypot(x - level.goal.position[0], z - level.goal.position[2]) < level.goal.radius + 1.4,
    );
    if (nearGoal) continue;
    const bridged = gap.samples.every(([x, z]) =>
      level.pieces.some((piece) => piece !== a && piece !== b && isRideable(piece) && coversPoint(piece, x, z)),
    );
    if (bridged) continue;
    const blocked = gap.samples.some(([x, z]) =>
      level.pieces.some((piece) => piece.type === "wall" && coversPoint(piece, x, z)),
    );
    if (a.type === "ramp" && blocked) {
      return `ramp jump blocked by a wall near [${gap.mid[0].toFixed(1)}, ${gap.mid[1].toFixed(1)}]`;
    }
    if (blocked) return `${a.type} to ${b.type} blocked by a wall near [${gap.mid[0].toFixed(1)}, ${gap.mid[1].toFixed(1)}]`;
    if (a.type === "ramp") continue;
    return `${a.type} to ${b.type} near [${gap.mid[0].toFixed(1)}, ${gap.mid[1].toFixed(1)}]`;
  }
  return null;
}

function isRideable(piece) {
  return piece.type === "box" || piece.type === "strip" || piece.type === "ramp" || piece.type === "tightrope" || piece.type === "loop";
}

function openGap(a, b) {
  let best = Infinity;
  let from = null;
  let to = null;
  for (const pa of samplePiece(a)) {
    for (const pb of samplePiece(b)) {
      const dist = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
      if (dist < best) {
        best = dist;
        from = pa;
        to = pb;
      }
    }
  }
  if (!from || !to || !(best > 0.28)) return null;
  const samples = [0.3, 0.5, 0.7].map((t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
  return { mid: samples[1], samples };
}

function piecesTouch(a, b) {
  const samples = samplePiece(a);
  return samples.some(([x, z]) => coversPoint(b, x, z)) || samplePiece(b).some(([x, z]) => coversPoint(a, x, z));
}

function gapMidpoint(a, b) {
  const ax = a.position?.[0] ?? a.center?.[0];
  const az = a.position?.[2] ?? a.center?.[2];
  const bx = b.position?.[0] ?? b.center?.[0];
  const bz = b.position?.[2] ?? b.center?.[2];
  if (![ax, az, bx, bz].every(Number.isFinite)) return null;
  return [(ax + bx) / 2, (az + bz) / 2];
}

function samplePiece(piece) {
  if (piece.type === "loop") {
    const yaw = ((piece.yawDeg ?? 0) * Math.PI) / 180;
    return [-1, 1].map((t) => [
      piece.center[0] + Math.sin(yaw) * piece.radius * t,
      piece.center[2] + Math.cos(yaw) * piece.radius * t,
    ]);
  }
  if (piece.type === "tightrope") {
    const yaw = ((piece.yawDeg ?? 0) * Math.PI) / 180;
    return [-0.5, 0, 0.5].map((t) => [
      piece.position[0] + Math.sin(yaw) * piece.length * t,
      piece.position[2] + Math.cos(yaw) * piece.length * t,
    ]);
  }
  const yaw = ((piece.rotationDeg?.[1] ?? piece.yawDeg ?? 0) * Math.PI) / 180;
  const hx = (piece.size?.[0] ?? 0.4) / 2;
  const hz = (piece.size?.[2] ?? 0.4) / 2;
  const pts = [];
  for (const lx of [-hx, 0, hx]) {
    for (const lz of [-hz, 0, hz]) {
      pts.push([
        piece.position[0] + lx * Math.cos(yaw) + lz * Math.sin(yaw),
        piece.position[2] - lx * Math.sin(yaw) + lz * Math.cos(yaw),
      ]);
    }
  }
  return pts;
}

function coversPoint(piece, x, z) {
  if (piece.type === "loop") {
    const yaw = ((piece.yawDeg ?? 0) * Math.PI) / 180;
    const dx = x - piece.center[0];
    const dz = z - piece.center[2];
    const localX = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const localZ = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return Math.abs(localX) <= piece.width / 2 + 0.2 && Math.abs(localZ) <= piece.radius + 0.25;
  }
  if (piece.type === "tightrope") {
    const yaw = ((piece.yawDeg ?? 0) * Math.PI) / 180;
    const dx = x - piece.position[0];
    const dz = z - piece.position[2];
    const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    return Math.abs(along) <= piece.length / 2 + 0.05 && Math.abs(side) <= piece.radius + 0.05;
  }
  const yaw = ((piece.rotationDeg?.[1] ?? piece.yawDeg ?? 0) * Math.PI) / 180;
  const dx = x - piece.position[0];
  const dz = z - piece.position[2];
  const localX = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const localZ = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const halfX = (piece.size?.[0] ?? 0.4) / 2 + 0.06;
  const halfZ = (piece.size?.[2] ?? piece.size?.[0] ?? 0.4) / 2 + 0.06;
  return Math.abs(localX) <= halfX && Math.abs(localZ) <= halfZ;
}

console.log("levels ok");
