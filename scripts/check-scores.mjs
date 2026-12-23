const base = process.env.SCORE_API_BASE?.trim() || "http://127.0.0.1:3000";

async function request(path, init) {
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  return { status: response.status, body, headers: response.headers };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const stamp = Date.now().toString(36).slice(-6);
const name = `Chk${stamp}`;

const created = await request("/api/scores", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name, score: 1840, level: 1, timeMs: 42000, lives: 3 }),
});
assert(created.status === 201, `POST valid score expected 201, got ${created.status}`);
assert(created.body?.score?.name === name, "POST valid score did not return the saved name");
assert(created.headers.get("cache-control")?.includes("no-store"), "POST missing Cache-Control: no-store");

const listed = await request("/api/scores?level=1");
assert(listed.status === 200, `GET scores expected 200, got ${listed.status}`);
assert(
  Array.isArray(listed.body?.scores) && listed.body.scores.some((row) => row.name === name && row.score === 1840),
  "GET scores did not include the saved row",
);

const rejected = await request("/api/scores", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "", score: 10, level: 1, timeMs: 1, lives: 1 }),
});
assert(rejected.status === 400, `POST invalid name expected 400, got ${rejected.status}`);

const coerced = await request("/api/scores", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "Bool", score: true, level: 1, timeMs: 1, lives: 1 }),
});
assert(coerced.status === 400, `POST boolean score expected 400, got ${coerced.status}`);

const tooHigh = await request("/api/scores", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "High", score: 2701, level: 1, timeMs: 1, lives: 3 }),
});
assert(tooHigh.status === 400, `POST score 2701 expected 400, got ${tooHigh.status}`);

console.log("check-scores: ok");
console.log(`saved ${name} and listed it on level 1`);
