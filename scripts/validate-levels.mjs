import { readdir, readFile } from "node:fs/promises";

const types = new Set(["box", "strip", "wall", "ramp", "tightrope", "loop", "boost", "gravity", "hazard", "goal"]);

function fail(message) {
  console.error(message);
  process.exit(1);
}

const files = (await readdir("src/levels")).filter((name) => /^level-\d+\.json$/.test(name)).sort();
if (files.length !== 30) fail(`expected 30 level files, found ${files.length}`);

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
  if (!Array.isArray(level.pieces) || level.pieces.length < 4) fail(`level ${level.id} needs a course`);
  for (const piece of level.pieces) {
    if (!types.has(piece.type)) fail(`level ${level.id} has unknown piece ${piece.type}`);
  }
  if (level.id === 1) {
    const hasRamp = level.pieces.some((piece) => piece.type === "ramp");
    const hasStrip = level.pieces.some((piece) => piece.type === "strip");
    if (!hasRamp || !hasStrip) fail("level 1 should include a ramp and a narrow strip");
    if (!level.tray || !(level.tray.rimHeight > 0) || !(level.tray.thickness > 0)) {
      fail("level 1 needs a wooden tray");
    }
    const shortWall = level.pieces.find((piece) => piece.type === "wall" && !(piece.size?.[1] >= 0.68));
    if (shortWall) fail("level 1 walls must be at least as tall as the armadillo");
  } else {
    const holeBoost = level.pieces.some(
      (piece) =>
        piece.type === "boost" &&
        piece.direction?.[1] > 0.9 &&
        Math.hypot(piece.position[0] - level.goal.position[0], piece.position[2] - level.goal.position[2]) < 0.25,
    );
    if (!holeBoost) fail(`level ${level.id} needs an upward boost in the finish hole`);
  }
}

console.log("levels ok");
