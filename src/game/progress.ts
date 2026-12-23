import { FIRST_LEVEL, LEVEL_SLOT_COUNT, LEVELS } from "@/levels";
import { HATS, hatsUnlockedAt, isHatId, isHatUnlocked, type HatId } from "./hats";

const STORAGE_KEY = "dillo.progress.v1";
const LEGACY_HAT_KEY = "dillo.playerProgress";

/** Campaign and hat progress saved on this device. */
export type PlayerProgress = {
  started: boolean;
  lastLevel: number;
  highestReached: number;
  highestCleared: number;
  highestLevelReached: number;
  unlockedHats: HatId[];
  equippedHat: HatId | null;
};

export type CampaignProgress = PlayerProgress;

function clampLevel(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(LEVEL_SLOT_COUNT, Math.floor(value)));
}

function uniqueHats(ids: unknown[]): HatId[] {
  const seen = new Set<HatId>();
  const hats: HatId[] = [];
  for (const id of ids) {
    if (!isHatId(id) || seen.has(id)) continue;
    seen.add(id);
    hats.push(id);
  }
  return hats;
}

export function defaultProgress(): PlayerProgress {
  return {
    started: false,
    lastLevel: FIRST_LEVEL,
    highestReached: 0,
    highestCleared: 0,
    highestLevelReached: 1,
    unlockedHats: hatsUnlockedAt(1),
    equippedHat: null,
  };
}

function normalize(raw: Partial<PlayerProgress> | null | undefined): PlayerProgress {
  const highestReached = clampLevel(
    raw?.highestReached ?? raw?.highestLevelReached ?? 0,
    0,
  );
  const highestCleared = Math.min(
    clampLevel(raw?.highestCleared ?? 0, 0),
    highestReached || clampLevel(raw?.highestCleared ?? 0, 0),
  );
  const highestLevelReached = Math.max(1, highestReached, clampLevel(raw?.highestLevelReached ?? 1, 1));
  const unlockedHats = uniqueHats([
    ...(Array.isArray(raw?.unlockedHats) ? raw.unlockedHats : []),
    ...hatsUnlockedAt(highestLevelReached),
  ]).filter((id) => isHatUnlocked(id, highestLevelReached));
  const equippedHat =
    raw?.equippedHat && isHatId(raw.equippedHat) && unlockedHats.includes(raw.equippedHat)
      ? raw.equippedHat
      : null;
  const lastLevel = Math.max(FIRST_LEVEL, clampLevel(raw?.lastLevel, FIRST_LEVEL));
  return {
    started: Boolean(raw?.started) || highestReached > 0 || highestCleared > 0,
    lastLevel,
    highestReached: Math.max(highestReached, highestCleared),
    highestCleared,
    highestLevelReached,
    unlockedHats,
    equippedHat,
  };
}

function readStored(): Partial<PlayerProgress> | null {
  if (typeof window === "undefined") return null;
  try {
    const current = window.localStorage.getItem(STORAGE_KEY);
    if (current) return JSON.parse(current) as Partial<PlayerProgress>;
    const legacyHats = window.localStorage.getItem(LEGACY_HAT_KEY);
    if (legacyHats) return JSON.parse(legacyHats) as Partial<PlayerProgress>;
    return null;
  } catch {
    return null;
  }
}

export function loadProgress(): PlayerProgress {
  return normalize(readStored());
}

export function saveProgress(progress: PlayerProgress): PlayerProgress {
  const next = normalize(progress);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode or a full store should not block play.
    }
  }
  return next;
}

export function emptyProgress(): PlayerProgress {
  return defaultProgress();
}

export function hasProgress(progress: PlayerProgress = loadProgress()): boolean {
  return progress.started || progress.highestReached > 0 || progress.highestCleared > 0;
}

export function isLevelInstalled(id: number): boolean {
  return Boolean(LEVELS[id]);
}

export function isLevelUnlocked(id: number, progress: PlayerProgress = loadProgress()): boolean {
  if (id < FIRST_LEVEL || id > LEVEL_SLOT_COUNT) return false;
  if (id === FIRST_LEVEL) return true;
  return progress.highestCleared >= id - 1 || progress.highestReached >= id;
}

export function reachLevel(progress: PlayerProgress, level: number): PlayerProgress {
  const reached = Math.max(progress.highestReached, clampLevel(level, FIRST_LEVEL));
  const highestLevelReached = Math.max(1, reached);
  const unlockedHats = uniqueHats([...progress.unlockedHats, ...hatsUnlockedAt(highestLevelReached)]);
  return normalize({
    ...progress,
    started: true,
    lastLevel: Math.max(FIRST_LEVEL, clampLevel(level, progress.lastLevel)),
    highestReached: reached,
    highestLevelReached,
    unlockedHats,
  });
}

export function recordLevelStart(levelId: number): PlayerProgress {
  return saveProgress(reachLevel(loadProgress(), levelId));
}

export function recordLevelClear(levelId: number): PlayerProgress {
  const current = loadProgress();
  const cleared = clampLevel(levelId, FIRST_LEVEL);
  const nextLevel = Math.min(LEVEL_SLOT_COUNT, cleared + 1);
  const unlocked = reachLevel(
    {
      ...current,
      started: true,
      highestCleared: Math.max(current.highestCleared, cleared),
    },
    nextLevel,
  );
  return saveProgress({ ...unlocked, lastLevel: cleared });
}

export function continueLevelId(progress: PlayerProgress = loadProgress()): number {
  const unlockedCap = Math.min(LEVEL_SLOT_COUNT, Math.max(FIRST_LEVEL, progress.highestCleared + 1));
  if (
    progress.lastLevel >= FIRST_LEVEL &&
    progress.lastLevel <= unlockedCap &&
    isLevelInstalled(progress.lastLevel)
  ) {
    return progress.lastLevel;
  }
  for (let id = unlockedCap; id >= FIRST_LEVEL; id--) {
    if (isLevelInstalled(id) && isLevelUnlocked(id, progress)) return id;
  }
  return FIRST_LEVEL;
}

export function equipHat(progress: PlayerProgress, hatId: HatId | null): PlayerProgress {
  if (hatId && !progress.unlockedHats.includes(hatId)) return progress;
  return normalize({ ...progress, equippedHat: hatId });
}

export function newlyUnlockedHats(before: PlayerProgress, after: PlayerProgress): HatId[] {
  return after.unlockedHats.filter((id) => !before.unlockedHats.includes(id));
}

export function hatUnlockLabel(id: HatId): string {
  const hat = HATS.find((item) => item.id === id);
  return hat ? `Reach level ${hat.unlockLevel}` : "";
}
