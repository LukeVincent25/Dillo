import type { LevelDefinition, Piece } from "./types";

const PIECE_TYPES = new Set([
  "box",
  "strip",
  "wall",
  "ramp",
  "tightrope",
  "loop",
  "boost",
  "gravity",
  "hazard",
  "goal",
]);

function isVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

export function validateLevel(level: LevelDefinition): void {
  if (!Number.isInteger(level.id) || level.id < 1 || level.id > 30) {
    throw new Error("Level id must be an integer from 1 to 30.");
  }
  if (!level.name) throw new Error(`Level ${level.id} needs a name.`);
  if (!(level.timeLimitSec > 0)) throw new Error(`Level ${level.id} needs a positive time limit.`);
  if (!(level.lives > 0)) throw new Error(`Level ${level.id} needs lives.`);
  if (!isVec3(level.spawn)) throw new Error(`Level ${level.id} spawn must be a vec3.`);
  if (!Number.isFinite(level.killY)) throw new Error(`Level ${level.id} needs killY.`);
  if (!level.goal || level.goal.type !== "goal" || !isVec3(level.goal.position)) {
    throw new Error(`Level ${level.id} needs a goal.`);
  }
  if (!Array.isArray(level.pieces) || level.pieces.length === 0) {
    throw new Error(`Level ${level.id} needs pieces.`);
  }
  for (const piece of level.pieces) validatePiece(level.id, piece);
}

function validatePiece(levelId: number, piece: Piece): void {
  if (!piece || !PIECE_TYPES.has(piece.type)) {
    throw new Error(`Level ${levelId} has an unknown piece type.`);
  }
  if (piece.type === "loop") {
    if (!isVec3(piece.center) || !(piece.radius > 0) || !(piece.width > 0)) {
      throw new Error(`Level ${levelId} loop is incomplete.`);
    }
    return;
  }
  if (piece.type === "tightrope") {
    if (!isVec3(piece.position) || !(piece.length > 0) || !(piece.radius > 0)) {
      throw new Error(`Level ${levelId} tightrope is incomplete.`);
    }
    return;
  }
  if (piece.type === "goal") {
    if (!isVec3(piece.position) || !(piece.radius > 0)) {
      throw new Error(`Level ${levelId} goal is incomplete.`);
    }
    return;
  }
  if (piece.type === "hazard") {
    if (!isVec3(piece.position) || (!(piece.radius && piece.radius > 0) && !isVec3(piece.size))) {
      throw new Error(`Level ${levelId} hazard needs a radius or size.`);
    }
    return;
  }
  if (piece.type === "boost") {
    if (!isVec3(piece.position) || !isVec3(piece.size) || !isVec3(piece.direction)) {
      throw new Error(`Level ${levelId} boost is incomplete.`);
    }
    return;
  }
  if (piece.type === "gravity") {
    if (!isVec3(piece.position) || !isVec3(piece.size) || !isVec3(piece.gravity)) {
      throw new Error(`Level ${levelId} gravity zone is incomplete.`);
    }
    return;
  }
  if (!("position" in piece) || !isVec3(piece.position) || !("size" in piece) || !isVec3(piece.size)) {
    throw new Error(`Level ${levelId} piece ${piece.type} needs position and size.`);
  }
}
