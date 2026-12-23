import { HATS, hatsUnlockedAt, isHatId, isHatUnlocked, type HatId } from "./hats";

const STORAGE_KEY = "dillo.playerProgress";
const MAX_LEVEL = 30;

export type PlayerProgress = {
  highestLevelReached: number;
  unlockedHats: HatId[];
  equippedHat: HatId | null;
};

function clampLevel(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(MAX_LEVEL, Math.round(value)));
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
    highestLevelReached: 1,
    unlockedHats: hatsUnlockedAt(1),
    equippedHat: null,
  };
}

function normalize(raw: Partial<PlayerProgress> | null | undefined): PlayerProgress {
  const highestLevelReached = clampLevel(raw?.highestLevelReached ?? 1);
  const unlockedHats = uniqueHats([
    ...(Array.isArray(raw?.unlockedHats) ? raw.unlockedHats : []),
    ...hatsUnlockedAt(highestLevelReached),
  ]).filter((id) => isHatUnlocked(id, highestLevelReached));
  const equippedHat =
    raw?.equippedHat && isHatId(raw.equippedHat) && unlockedHats.includes(raw.equippedHat)
      ? raw.equippedHat
      : null;
  return { highestLevelReached, unlockedHats, equippedHat };
}

export function loadProgress(): PlayerProgress {
  if (typeof window === "undefined") return defaultProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProgress();
    return normalize(JSON.parse(raw) as Partial<PlayerProgress>);
  } catch {
    return defaultProgress();
  }
}

export function saveProgress(progress: PlayerProgress): PlayerProgress {
  const next = normalize(progress);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function reachLevel(progress: PlayerProgress, level: number): PlayerProgress {
  const highestLevelReached = Math.max(progress.highestLevelReached, clampLevel(level));
  const unlockedHats = uniqueHats([...progress.unlockedHats, ...hatsUnlockedAt(highestLevelReached)]);
  return normalize({ ...progress, highestLevelReached, unlockedHats });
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
