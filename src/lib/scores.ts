export type ScoreRow = {
  id: number;
  player_name: string;
  score: number;
  level: number;
  time_ms: number;
  lives: number;
  created_at: string | Date;
};

export type ScorePayload = {
  id: number;
  name: string;
  score: number;
  level: number;
  timeMs: number;
  lives: number;
  createdAt: string;
};

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,15}$/;
const MAX_SCORE = 120 * 10 + 3 * 500;

export function parseScoreInput(body: unknown):
  | { ok: true; value: { name: string; score: number; level: number; timeMs: number; lives: number } }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Expected a JSON object." };
  }
  const raw = body as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const score = asInteger(raw.score);
  const level = asInteger(raw.level);
  const timeMs = asInteger(raw.timeMs);
  const lives = asInteger(raw.lives);
  if (!NAME_RE.test(name)) {
    return { ok: false, error: "Name must be 1–16 letters, numbers, spaces, dots, dashes, or underscores." };
  }
  if (level === null || level < 1 || level > 30) {
    return { ok: false, error: "Level must be an integer from 1 to 30." };
  }
  if (score === null || score < 0 || score > 100000) {
    return { ok: false, error: "Score is out of range." };
  }
  if (timeMs === null || timeMs < 0 || timeMs > 120000) {
    return { ok: false, error: "Time is out of range." };
  }
  if (lives === null || lives < 1 || lives > 3) {
    return { ok: false, error: "Lives must be from 1 to 3." };
  }
  if (score > MAX_SCORE) return { ok: false, error: "Score is higher than this ruleset allows." };
  return { ok: true, value: { name, score, level, timeMs, lives } };
}

export function parseLevelParam(value: string | null): { ok: true; level: number } | { ok: false; error: string } {
  if (value === null || value.trim() === "") return { ok: true, level: 1 };
  if (!/^[0-9]+$/.test(value.trim())) {
    return { ok: false, error: "Level must be an integer from 1 to 30." };
  }
  const level = Number(value.trim());
  if (!Number.isInteger(level) || level < 1 || level > 30) {
    return { ok: false, error: "Level must be an integer from 1 to 30." };
  }
  return { ok: true, level };
}

export function serializeScore(row: ScoreRow): ScorePayload {
  return {
    id: Number(row.id),
    name: row.player_name,
    score: Number(row.score),
    level: Number(row.level),
    timeMs: Number(row.time_ms),
    lives: Number(row.lives),
    createdAt: toIso(row.created_at),
  };
}

function asInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function toIso(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}
