import level01 from "./level-01.json";
import level02 from "./level-02.json";
import level03 from "./level-03.json";
import level04 from "./level-04.json";
import level05 from "./level-05.json";
import level06 from "./level-06.json";
import level07 from "./level-07.json";
import level08 from "./level-08.json";
import level09 from "./level-09.json";
import level10 from "./level-10.json";
import level11 from "./level-11.json";
import level12 from "./level-12.json";
import level13 from "./level-13.json";
import level14 from "./level-14.json";
import level15 from "./level-15.json";
import level16 from "./level-16.json";
import level17 from "./level-17.json";
import level18 from "./level-18.json";
import level19 from "./level-19.json";
import level20 from "./level-20.json";
import level21 from "./level-21.json";
import level22 from "./level-22.json";
import level23 from "./level-23.json";
import level24 from "./level-24.json";
import level25 from "./level-25.json";
import level26 from "./level-26.json";
import level27 from "./level-27.json";
import level28 from "./level-28.json";
import level29 from "./level-29.json";
import level30 from "./level-30.json";
import type { LevelDefinition } from "@/game/types";

export const LEVELS: Record<number, LevelDefinition> = {
  1: level01 as LevelDefinition,
  2: level02 as LevelDefinition,
  3: level03 as LevelDefinition,
  4: level04 as LevelDefinition,
  5: level05 as LevelDefinition,
  6: level06 as LevelDefinition,
  7: level07 as LevelDefinition,
  8: level08 as LevelDefinition,
  9: level09 as LevelDefinition,
  10: level10 as LevelDefinition,
  11: level11 as LevelDefinition,
  12: level12 as LevelDefinition,
  13: level13 as LevelDefinition,
  14: level14 as LevelDefinition,
  15: level15 as LevelDefinition,
  16: level16 as LevelDefinition,
  17: level17 as LevelDefinition,
  18: level18 as LevelDefinition,
  19: level19 as LevelDefinition,
  20: level20 as LevelDefinition,
  21: level21 as LevelDefinition,
  22: level22 as LevelDefinition,
  23: level23 as LevelDefinition,
  24: level24 as LevelDefinition,
  25: level25 as LevelDefinition,
  26: level26 as LevelDefinition,
  27: level27 as LevelDefinition,
  28: level28 as LevelDefinition,
  29: level29 as LevelDefinition,
  30: level30 as LevelDefinition,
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
