import { readFile } from "node:fs/promises";

const level = JSON.parse(await readFile("src/levels/level-01.json", "utf8"));
const types = new Set(["box", "strip", "wall", "ramp", "tightrope", "loop", "boost", "gravity", "hazard", "goal"]);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (level.id !== 1) fail("level-01.json must use id 1");
if (level.timeLimitSec !== 120) fail("level 1 time limit must be 120 seconds");
if (level.lives !== 3) fail("level 1 must start with 3 lives");
if (!level.goal || level.goal.type !== "goal") fail("level 1 needs a goal");
if (!Array.isArray(level.pieces) || level.pieces.length < 4) fail("level 1 needs a course");
for (const piece of level.pieces) {
  if (!types.has(piece.type)) fail(`unknown piece ${piece.type}`);
}
const hasRamp = level.pieces.some((piece) => piece.type === "ramp");
const hasStrip = level.pieces.some((piece) => piece.type === "strip");
if (!hasRamp || !hasStrip) fail("level 1 should include a ramp and a narrow strip");
console.log("levels ok");
