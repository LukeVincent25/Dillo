import { sql } from "@/lib/db";
import type { ScoreRow } from "@/lib/scores";

export async function listScores(level: number, limit = 10): Promise<ScoreRow[]> {
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 10) : 10;
  return sql<ScoreRow>(
    `select id, player_name, score, level, time_ms, lives, created_at
     from scores
     where level = $1
     order by score desc, created_at asc, id asc
     limit $2`,
    [level, safeLimit],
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
  const saved = rows[0];
  if (!saved) throw new Error("Score insert returned no row.");
  return saved;
}
