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
}

console.log("levels ok");
