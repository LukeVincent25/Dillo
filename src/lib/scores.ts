import { sql } from "@/lib/db";

export type ScoreRow = {
  id: number;
  player_name: string;
  score: number;
  level: number;
  time_ms: number;
  lives: number;
  created_at: string;
};

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,15}$/;

export function parseScoreInput(body: unknown):
  | { ok: true; value: { name: string; score: number; level: number; timeMs: number; lives: number } }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Expected a JSON object." };
  const raw = body as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const score = Number(raw.score);
  const level = Number(raw.level);
  const timeMs = Number(raw.timeMs);
  const lives = Number(raw.lives);
  if (!NAME_RE.test(name)) {
    return { ok: false, error: "Name must be 1–16 letters, numbers, spaces, dots, dashes, or underscores." };
  }
  if (!Number.isInteger(level) || level < 1 || level > 30) {
    return { ok: false, error: "Level must be an integer from 1 to 30." };
  }
  if (!Number.isInteger(score) || score < 0 || score > 100000) {
    return { ok: false, error: "Score is out of range." };
  }
  if (!Number.isInteger(timeMs) || timeMs < 0 || timeMs > 120000) {
    return { ok: false, error: "Time is out of range." };
  }
  if (!Number.isInteger(lives) || lives < 1 || lives > 3) {
    return { ok: false, error: "Lives must be from 1 to 3." };
  }
  const maxScore = 120 * 10 + 3 * 500 + 1000;
  if (score > maxScore) return { ok: false, error: "Score is higher than this ruleset allows." };
  return { ok: true, value: { name, score, level, timeMs, lives } };
}

export async function listScores(level: number, limit = 10): Promise<ScoreRow[]> {
  return sql<ScoreRow>(
    `select id, player_name, score, level, time_ms, lives, created_at
     from scores
     where level = $1
     order by score desc, created_at asc
     limit $2`,
    [level, limit],
  );
}

export async function insertScore(input: {
  name: string;
  score: number;
  level: number;
  timeMs: number;
  lives: number;
}): Promise<ScoreRow> {
  const rows = await sql<ScoreRow>(
    `insert into scores (player_name, score, level, time_ms, lives)
     values ($1, $2, $3, $4, $5)
     returning id, player_name, score, level, time_ms, lives, created_at`,
    [input.name, input.score, input.level, input.timeMs, input.lives],
  );
  return rows[0];
}
