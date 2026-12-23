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
  position: Vec3;
  radius: number;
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

export type LevelDefinition = {
  id: number;
  name: string;
  timeLimitSec: number;
  lives: number;
  spawn: Vec3;
  killY: number;
  goal: GoalPiece;
  pieces: Piece[];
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
