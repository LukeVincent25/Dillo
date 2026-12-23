import { NextResponse } from "next/server";
import { insertScore, listScores, parseScoreInput } from "@/lib/scores";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const level = Number(url.searchParams.get("level") ?? "1");
  if (!Number.isInteger(level) || level < 1 || level > 30) {
    return NextResponse.json({ error: "Level must be an integer from 1 to 30." }, { status: 400 });
  }
  const scores = await listScores(level, 10);
  return NextResponse.json({
    level,
    scores: scores.map((row) => ({
      id: row.id,
      name: row.player_name,
      score: row.score,
      level: row.level,
      timeMs: row.time_ms,
      lives: row.lives,
      createdAt: row.created_at,
    })),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const parsed = parseScoreInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const saved = await insertScore(parsed.value);
  return NextResponse.json(
    {
      score: {
        id: saved.id,
        name: saved.player_name,
        score: saved.score,
        level: saved.level,
        timeMs: saved.time_ms,
        lives: saved.lives,
        createdAt: saved.created_at,
      },
    },
    { status: 201 },
  );
}
