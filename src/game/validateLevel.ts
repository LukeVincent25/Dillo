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
  if (!level.goal || level.goal.type !== "goal" || level.goal.shape !== "hole" || !isVec3(level.goal.position)) {
    throw new Error(`Level ${level.id} needs a hole goal.`);
  }
  if (!(level.goal.radius > 0.36)) {
    throw new Error(`Level ${level.id} hole radius must be wider than the armadillo.`);
  }
  if (!Array.isArray(level.pieces) || level.pieces.length === 0) {
    throw new Error(`Level ${level.id} needs pieces.`);
  }
  if (level.tray) validateTray(level.id, level.tray);
  for (const piece of level.pieces) validatePiece(level.id, piece);
  if (level.id === 1) {
    for (const piece of level.pieces) {
      if (piece.type === "wall" && !(piece.size[1] >= 0.68)) {
        throw new Error("Level 1 walls must be at least as tall as the armadillo.");
      }
    }
  }
}

function validateTray(levelId: number, tray: NonNullable<LevelDefinition["tray"]>): void {
  const numbers = [tray.minX, tray.maxX, tray.minZ, tray.maxZ, tray.floorY, tray.rimHeight, tray.thickness];
  if (numbers.some((value) => !Number.isFinite(value))) {
    throw new Error(`Level ${levelId} tray needs finite bounds.`);
  }
  if (!(tray.maxX > tray.minX) || !(tray.maxZ > tray.minZ) || !(tray.rimHeight > 0) || !(tray.thickness > 0)) {
    throw new Error(`Level ${levelId} tray bounds are invalid.`);
  }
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
    if (!isVec3(piece.position) || !(piece.radius > 0) || piece.shape !== "hole") {
      throw new Error(`Level ${levelId} goal must be a hole.`);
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
