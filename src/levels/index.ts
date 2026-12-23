import level01 from "./level-01.json";
import type { LevelDefinition } from "@/game/types";

/** Implemented levels only. Slots 2–30 stay free for later workers. */
export const LEVELS: Record<number, LevelDefinition> = {
  1: level01 as LevelDefinition,
};

export const FIRST_LEVEL = 1;
export const LEVEL_SLOT_COUNT = 30;

export function getLevel(id: number): LevelDefinition {
  const level = LEVELS[id];
  if (!level) {
    throw new Error(`Level ${id} is not installed. See LEVELS.md.`);
  }
  return level;
}

export function hasLevel(id: number): boolean {
  return Boolean(LEVELS[id]);
}
