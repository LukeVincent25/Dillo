import type { LevelDefinition, Piece } from "./types";

/**
 * Dev-only course for proving a right-angle chase turn.
 * It is not one of the player levels.
 */
export const QUARTER_TURN_COURSE: LevelDefinition = {
  id: 0,
  name: "Quarter Turn Check",
  timeLimitSec: 90,
  lives: 3,
  spawn: [0, 0.72, 10.2],
  killY: -2.2,
  tuning: {
    gravity: 16,
    tiltDegrees: 24,
    tiltGain: 0.92,
    maxSpeed: 5.2,
  },
  camera: {
    distance: 8.8,
    height: 6.2,
  },
  tray: {
    minX: -3.8,
    maxX: 42.5,
    minZ: -21.6,
    maxZ: 13.4,
    floorY: -2.5,
    rimHeight: 2.9,
    thickness: 0.22,
  },
  goal: {
    type: "goal",
    shape: "hole",
    position: [39.2, 0.15, -18.2],
    radius: 0.62,
    depth: 1.1,
    blast: 12,
  },
  pieces: buildPieces(),
};

function buildPieces(): Piece[] {
  const pieces: Piece[] = [];
  // Opening lane runs toward −Z, heading 0.
  for (let z = 11.2; z >= -15.2; z -= 3.4) {
    pieces.push(deck(0, z, 3.2, 3.5));
    pieces.push(wall(-1.68, z, 0.16, 3.5));
    if (z > -13.4) pieces.push(wall(1.68, z, 0.16, 3.5));
  }
  // Right-angle corner. The platform overlaps the opening lane so the ball
  // can roll onto the new heading without dropping through a gap.
  pieces.push(deck(1.6, -16.6, 6.4, 4.2));
  pieces.push(deck(2.4, -18.2, 8.0, 3.6));
  pieces.push(wall(-1.68, -18.0, 0.16, 4.4));
  pieces.push(wall(2.2, -20.08, 8.2, 0.16));
  // New lane runs toward +X, heading π/2.
  for (let x = 6.8; x <= 36.2; x += 3.6) {
    pieces.push(deck(x, -18.2, 3.7, 3.3));
    pieces.push(wall(x, -16.48, 3.7, 0.16));
    pieces.push(wall(x, -19.92, 3.7, 0.16));
  }
  pieces.push(wall(41.3, -18.2, 0.16, 3.3));
  return pieces;
}

function deck(x: number, z: number, width: number, depth: number): Piece {
  return {
    type: "box",
    position: [x, 0, z],
    size: [width, 0.3, depth],
    material: "oak",
  };
}

function wall(x: number, z: number, width: number, depth: number): Piece {
  return {
    type: "wall",
    position: [x, 0.46, z],
    size: [width, 0.72, depth],
    material: "walnut",
  };
}
