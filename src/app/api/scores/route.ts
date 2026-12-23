import { NextResponse } from "next/server";
import { insertScore, listScores, parseLevelParam, parseScoreInput, serializeScore } from "@/lib/scores";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsedLevel = parseLevelParam(url.searchParams.get("level"));
  if (!parsedLevel.ok) {
    return NextResponse.json({ error: parsedLevel.error }, { status: 400, headers: noStore });
  }
  try {
    const scores = await listScores(parsedLevel.level, 10);
    return NextResponse.json(
      {
        level: parsedLevel.level,
        scores: scores.map(serializeScore),
      },
      { headers: noStore },
    );
  } catch {
    return NextResponse.json({ error: "Could not load scores." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400, headers: noStore });
  }
  const parsed = parseScoreInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400, headers: noStore });
  }
  try {
    const saved = await insertScore(parsed.value);
    return NextResponse.json({ score: serializeScore(saved) }, { status: 201, headers: noStore });
  } catch {
    return NextResponse.json({ error: "Could not save the score." }, { status: 500, headers: noStore });
  }
}
