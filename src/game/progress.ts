import { FIRST_LEVEL, LEVEL_SLOT_COUNT, LEVELS } from "@/levels";

const STORAGE_KEY = "dillo.progress.v1";

/** Campaign progress saved on this device. Cosmetics and later menus can read it. */
export type CampaignProgress = {
  started: boolean;
  lastLevel: number;
  highestReached: number;
  highestCleared: number;
};

export function emptyProgress(): CampaignProgress {
  return {
    started: false,
    lastLevel: FIRST_LEVEL,
    highestReached: 0,
    highestCleared: 0,
  };
}

export function loadProgress(): CampaignProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProgress();
    return sanitize(JSON.parse(raw) as Partial<CampaignProgress>);
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(progress: CampaignProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitize(progress)));
  } catch {
    // Private mode or a full store should not block play.
  }
}

export function hasProgress(progress: CampaignProgress = loadProgress()): boolean {
  return progress.started || progress.highestReached > 0 || progress.highestCleared > 0;
}

export function isLevelInstalled(id: number): boolean {
  return Boolean(LEVELS[id]);
}

export function isLevelUnlocked(id: number, progress: CampaignProgress = loadProgress()): boolean {
  if (id < FIRST_LEVEL || id > LEVEL_SLOT_COUNT) return false;
  if (id === FIRST_LEVEL) return true;
  return progress.highestCleared >= id - 1 || progress.highestReached >= id;
}

export function recordLevelStart(levelId: number): CampaignProgress {
  const current = loadProgress();
  const next = sanitize({
    ...current,
    started: true,
    lastLevel: levelId,
    highestReached: Math.max(current.highestReached, levelId),
  });
  saveProgress(next);
  return next;
}

export function recordLevelClear(levelId: number): CampaignProgress {
  const current = loadProgress();
  const next = sanitize({
    ...current,
    started: true,
    lastLevel: levelId,
    highestReached: Math.max(current.highestReached, levelId),
    highestCleared: Math.max(current.highestCleared, levelId),
  });
  saveProgress(next);
  return next;
}

/** Level Continue should open: last played if still valid, otherwise the next unlocked course. */
export function continueLevelId(progress: CampaignProgress = loadProgress()): number {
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

function sanitize(value: Partial<CampaignProgress>): CampaignProgress {
  const lastLevel = clampLevel(value.lastLevel, FIRST_LEVEL);
  const highestReached = clampLevel(value.highestReached, 0);
  const highestCleared = clampLevel(value.highestCleared, 0);
  return {
    started: Boolean(value.started) || highestReached > 0 || highestCleared > 0,
    lastLevel,
    highestReached,
    highestCleared: Math.min(highestCleared, highestReached || highestCleared),
  };
}

function clampLevel(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(LEVEL_SLOT_COUNT, Math.floor(value)));
}
