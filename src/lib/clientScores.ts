export type ClientScore = {
  name: string;
  score: number;
};

export type ScoreSaveResult =
  | { ok: true; source: "server" | "device" }
  | { ok: false; error: string };

export type ScoreListResult = {
  scores: ClientScore[];
  source: "server" | "device";
  note?: string;
};

const STORAGE_KEY = "dillo.scores.v1";
const NAME_KEY = "dillo-score-name";
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,15}$/;
const MAX_SCORE = 30 * (120 * 10 + 3 * 500);
const DEVICE_NOTE = "Scores are saved on this device. GitHub Pages cannot run the score server.";
const LEVEL_COUNT = 30;

type StoredScore = {
  id: number;
  name: string;
  score: number;
  level: number;
  timeMs: number;
  lives: number;
  createdAt: string;
};

function scoresUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${base}${path}`;
}

export function validateLocalScore(input: {
  name: string;
  score: number;
  level: number;
  timeMs: number;
  lives: number;
}): { ok: true; name: string } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!NAME_RE.test(name)) {
    return { ok: false, error: "Name must be 1–16 letters, numbers, spaces, dots, dashes, or underscores." };
  }
  if (!Number.isInteger(input.level) || input.level < 1 || input.level > 30) {
    return { ok: false, error: "Level must be an integer from 1 to 30." };
  }
  if (!Number.isInteger(input.score) || input.score < 0 || input.score > 100000) {
    return { ok: false, error: "Score is out of range." };
  }
  if (!Number.isInteger(input.timeMs) || input.timeMs < 0 || input.timeMs > 120000) {
    return { ok: false, error: "Time is out of range." };
  }
  if (!Number.isInteger(input.lives) || input.lives < 0 || input.lives > 3) {
    return { ok: false, error: "Lives must be from 0 to 3." };
  }
  if (input.score > MAX_SCORE) return { ok: false, error: "Score is higher than this ruleset allows." };
  return { ok: true, name };
}

export async function saveClientScore(input: {
  name: string;
  score: number;
  level: number;
  timeMs: number;
  lives: number;
}): Promise<ScoreSaveResult> {
  const parsed = validateLocalScore(input);
  if (!parsed.ok) return parsed;

  try {
    const response = await fetch(scoresUrl("/api/scores"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ ...input, name: parsed.name }),
    });
    const payload = await readJson(response);
    if (response.ok) return { ok: true, source: "server" };
    if (response.status === 400) {
      return { ok: false, error: payload.error ?? "Could not save the score." };
    }
  } catch {
    // Static hosts and offline browsers have no score API.
  }

  try {
    writeLocalScore({ ...input, name: parsed.name });
    return { ok: true, source: "device" };
  } catch {
    return { ok: false, error: "Could not save the score on this device." };
  }
}

export async function listClientScores(level: number): Promise<ScoreListResult> {
  const remote = await fetchLevelScores(level);
  if (remote) return remote;
  return deviceScores(readLocalScores(level));
}

export async function listTopClientScores(limit = 10): Promise<ScoreListResult> {
  const first = await fetchLevelScores(1);
  if (!first) return deviceScores(readTopLocalScores(limit));

  const merged = [...first.scores];
  const rest = await Promise.all(
    Array.from({ length: LEVEL_COUNT - 1 }, (_, index) => fetchLevelScores(index + 2)),
  );
  for (const board of rest) {
    if (board) merged.push(...board.scores);
  }
  merged.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return { scores: merged.slice(0, limit), source: "server" };
}

export function deviceScoreNote(): string {
  return DEVICE_NOTE;
}

export function readLastPlayerName(): string {
  try {
    const stored = window.localStorage.getItem(NAME_KEY)?.trim() ?? "";
    if (NAME_RE.test(stored)) return stored;
  } catch {
    /* Private mode can block storage. */
  }
  return "";
}

export function persistLastPlayerName(name: string): void {
  const trimmed = name.trim();
  if (!NAME_RE.test(trimmed)) return;
  try {
    window.localStorage.setItem(NAME_KEY, trimmed);
  } catch {
    /* Private mode can block storage. */
  }
}

async function fetchLevelScores(level: number): Promise<ScoreListResult | null> {
  try {
    const response = await fetch(scoresUrl(`/api/scores?level=${level}`), { cache: "no-store" });
    const payload = await readJson(response);
    if (!response.ok || !Array.isArray(payload.scores)) return null;
    return {
      scores: payload.scores
        .filter((row) => row && typeof row.name === "string" && typeof row.score === "number")
        .map((row) => ({ name: row.name, score: row.score })),
      source: "server",
    };
  } catch {
    return null;
  }
}

function deviceScores(rows: StoredScore[]): ScoreListResult {
  return {
    scores: rows.map((row) => ({ name: row.name, score: row.score })),
    source: "device",
    note: DEVICE_NOTE,
  };
}

function readAllLocalScores(): StoredScore[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStoredScore);
  } catch {
    return [];
  }
}

function readLocalScores(level: number): StoredScore[] {
  return readAllLocalScores()
    .filter((row) => row.level === level)
    .sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .slice(0, 10);
}

function readTopLocalScores(limit: number): StoredScore[] {
  return readAllLocalScores()
    .sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .slice(0, limit);
}

function writeLocalScore(input: {
  name: string;
  score: number;
  level: number;
  timeMs: number;
  lives: number;
}): void {
  const rows = readAllLocalScores();
  const nextId = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  rows.push({
    id: nextId,
    name: input.name,
    score: input.score,
    level: input.level,
    timeMs: input.timeMs,
    lives: input.lives,
    createdAt: new Date().toISOString(),
  });
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
}

function isStoredScore(value: unknown): value is StoredScore {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "number" &&
    typeof row.name === "string" &&
    typeof row.score === "number" &&
    typeof row.level === "number" &&
    typeof row.timeMs === "number" &&
    typeof row.lives === "number" &&
    typeof row.createdAt === "string"
  );
}

async function readJson(response: Response): Promise<{
  error?: string;
  scores?: { name: string; score: number }[];
}> {
  try {
    return (await response.json()) as {
      error?: string;
      scores?: { name: string; score: number }[];
    };
  } catch {
    return {};
  }
}
