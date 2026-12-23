export type Vec3 = [number, number, number];

export type MaterialName =
  | "oak"
  | "walnut"
  | "steel"
  | "brass"
  | "rubber"
  | "hazard"
  | "boost"
  | "stone";

export type BoxPiece = {
  type: "box" | "strip" | "wall";
  position: Vec3;
  size: Vec3;
  rotationDeg?: Vec3;
  material?: MaterialName;
};

export type RampPiece = {
  type: "ramp";
  position: Vec3;
  size: Vec3;
  pitchDeg: number;
  yawDeg?: number;
  material?: MaterialName;
};

export type TightropePiece = {
  type: "tightrope";
  position: Vec3;
  length: number;
  radius: number;
  yawDeg?: number;
  material?: MaterialName;
};

export type LoopPiece = {
  type: "loop";
  center: Vec3;
  radius: number;
  width: number;
  thickness?: number;
  startDeg?: number;
  endDeg?: number;
  segments?: number;
  yawDeg?: number;
  material?: MaterialName;
};

export type BoostPiece = {
  type: "boost";
  position: Vec3;
  size: Vec3;
  direction: Vec3;
  strength: number;
  yawDeg?: number;
};

export type GravityPiece = {
  type: "gravity";
  position: Vec3;
  size: Vec3;
  gravity: Vec3;
};

export type HazardPiece = {
  type: "hazard";
  position: Vec3;
  size?: Vec3;
  radius?: number;
};

export type GoalPiece = {
  type: "goal";
  /** The finish is always a hole in the deck, never a ring. */
  shape: "hole";
  /** Center of the hole opening. Y is the deck surface. */
  position: Vec3;
  radius: number;
  /** How far the shaft drops below the surface. */
  depth?: number;
  /** Upward launch speed after the ball drops in. */
  blast?: number;
};

export type Piece =
  | BoxPiece
  | RampPiece
  | TightropePiece
  | LoopPiece
  | BoostPiece
  | GravityPiece
  | HazardPiece
  | GoalPiece;

export type TrayDefinition = {
  /** Inner play area, in meters. The raised rim sits outside these edges. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Top of the tray floor. */
  floorY: number;
  /** Height of the raised rim above the tray floor. */
  rimHeight: number;
  /** Rim and floor thickness. */
  thickness: number;
};

export type LevelDefinition = {
  id: number;
  name: string;
  timeLimitSec: number;
  lives: number;
  spawn: Vec3;
  killY: number;
  goal: GoalPiece;
  pieces: Piece[];
  /** Wooden labyrinth box. Level 1 sits in a tray on a table. */
  tray?: TrayDefinition;
  tuning?: {
    gravity?: number;
    tiltDegrees?: number;
    tiltGain?: number;
    maxSpeed?: number;
  };
  environment?: {
    fogDensity?: number;
    sunIntensity?: number;
  };
  camera?: {
    distance?: number;
    height?: number;
  };
};

export type GamePhase =
  | "boot"
  | "title"
  | "levelselect"
  | "playing"
  | "respawning"
  | "won"
  | "gameover";
