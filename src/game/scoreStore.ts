import { parseLevelParam, parseScoreInput, type ScorePayload } from "@/lib/scores";

function storageKey(level: number): string {
  return `dillo-scores-${level}`;
}

function remoteBase(): string {
  return (process.env.NEXT_PUBLIC_SCORE_API_BASE ?? "").trim().replace(/\/$/, "");
}

function readLevel(level: number): ScorePayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(level));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isScore);
  } catch {
    return [];
  }
}

function writeLevel(level: number, scores: ScorePayload[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey(level), JSON.stringify(scores.slice(0, 10)));
}

function isScore(value: unknown): value is ScorePayload {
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

function sortScores(scores: ScorePayload[]): ScorePayload[] {
  return [...scores].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id - b.id;
  });
}

function listLocalScores(level: number): ScorePayload[] {
  const parsed = parseLevelParam(String(level));
  if (!parsed.ok) return [];
  return sortScores(readLevel(parsed.level)).slice(0, 10);
}

function saveLocalScore(body: unknown): { ok: true; score: ScorePayload } | { ok: false; error: string } {
  const parsed = parseScoreInput(body);
  if (!parsed.ok) return parsed;
  const scores = readLevel(parsed.value.level);
  const saved: ScorePayload = {
    id: scores.reduce((max, row) => Math.max(max, row.id), 0) + 1,
    ...parsed.value,
    createdAt: new Date().toISOString(),
  };
  writeLevel(parsed.value.level, sortScores([...scores, saved]));
  return { ok: true, score: saved };
}

async function readJson(response: Response): Promise<{ error?: string; scores?: ScorePayload[]; score?: ScorePayload }> {
  try {
    return (await response.json()) as { error?: string; scores?: ScorePayload[]; score?: ScorePayload };
  } catch {
    return {};
  }
}

export async function listScores(level: number): Promise<ScorePayload[]> {
  const base = remoteBase();
  if (base) {
    try {
      const response = await fetch(`${base}/api/scores?level=${level}`, { cache: "no-store" });
      const payload = await readJson(response);
      if (response.ok && Array.isArray(payload.scores)) return payload.scores.filter(isScore);
    } catch {
      // Fall through to scores saved in this browser.
    }
  }
  return listLocalScores(level);
}

export async function saveScore(
  body: unknown,
): Promise<{ ok: true; score: ScorePayload } | { ok: false; error: string }> {
  const parsed = parseScoreInput(body);
  if (!parsed.ok) return parsed;
  const base = remoteBase();
  if (base) {
    try {
      const response = await fetch(`${base}/api/scores`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(parsed.value),
      });
      const payload = await readJson(response);
      if (response.ok && payload.score && isScore(payload.score)) {
        saveLocalScore(parsed.value);
        return { ok: true, score: payload.score };
      }
      if (!response.ok && payload.error) return { ok: false, error: payload.error };
    } catch {
      // Shared scores are optional on the static Pages build.
    }
  }
  return saveLocalScore(parsed.value);
}
