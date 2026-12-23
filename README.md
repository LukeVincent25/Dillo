# Dillo

Dillo is a mobile marble game. The player is a rolled-up armadillo. The only play control is tilting the phone. The course is data-driven so later levels can add new layouts without rewriting the engine.

## Stack

- **Next.js and React** serve the game page and the score API from one app.
- **Three.js** draws the wooden tray, table, and course with physically based materials, image-based lighting, and shadows.
- **Rapier** (`@dimforge/rapier3d-compat`) runs the rigid-body simulation, including continuous collision so the ball does not tunnel through the deck.
- **Postgres** stores scores on the published app. Local development uses PGlite and keeps the same SQL.

This stays inside a mobile browser: no native app, no game plugin, and gyroscope input from `DeviceOrientationEvent`.

## Structure

```
src/app/                 Page, styles, and /api/scores
src/components/GameRoot.tsx
src/game/                Engine, physics level builder, armadillo, tilt input
src/levels/              Level JSON and the level registry
src/lib/                 Score validation and database access
migrations/              Score table
LEVELS.md                Level format and free slots
```

Levels 1–30 are in `src/levels/`. See [LEVELS.md](LEVELS.md).

## Run on a computer

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

A desktop usually has no gyroscope. For development only, open `http://localhost:3000/?dev=1`. Arrow keys or WASD inject tilt, and `window.__DILLO_TEST__` can start a run, set tilt, and read state. That path is hidden unless the `dev=1` query is present. It is not the player control.

```bash
npm run build
npm start
```

GitHub Pages serves the `gh-pages` branch at [https://lukevincent25.github.io/Dillo/](https://lukevincent25.github.io/Dillo/). Rebuild with `npm run build:pages`, which exports the game under `/Dillo/`, then publish that `out/` directory to `gh-pages`. Source stays on `main`. The static site saves scores in the browser. Set `NEXT_PUBLIC_SCORE_API_BASE` if a shared score server is available.

## Open on a phone

Phone browsers cannot open this computer's `localhost`. Publish or otherwise serve the app at an **HTTPS** address, then on the phone open that URL in Safari (iPhone) or Chrome (Android).

1. Tap **Play**, or **Continue** if this phone already has progress. **Levels** opens the course list.
2. On iPhone, allow **Motion & Orientation Access** when asked. That prompt appears only after a tap, and only on HTTPS.
3. Hold the phone in a comfortable resting tilt. That pose is the neutral point. Tilt to roll.
4. Roll through the wooden tray and into the hole before the two-minute timer ends. The hole blasts the armadillo upward and clears the course. You have 3 lives. Falling onto the tray floor, touching a hazard, or running out of time costs a life.

There are no on-screen arrows, d-pad, joystick, or arrow buttons. Tilt is the only play control.

Hats unlock as you reach later levels. Pick one from the title card. Hats are visual only.

## Score API

Scores persist in the `scores` table. The published app stores them in Postgres. Local development stores them in `.pglite/`, so a restart of `npm run dev` still lists scores that were saved earlier. Responses use `Cache-Control: no-store`.

After a course clear, the win card can submit a name and score, then reload the board for that level.

### `GET /api/scores?level=1`

Returns the top 10 scores for that level, highest first. Ties keep the earlier `createdAt`, then the lower `id`. If `level` is omitted, the API uses level 1.

```json
{
  "level": 1,
  "scores": [
    {
      "id": 1,
      "name": "Ada",
      "score": 1840,
      "level": 1,
      "timeMs": 42000,
      "lives": 3,
      "createdAt": "2026-12-23T18:00:00.000Z"
    }
  ]
}
```

`level` must be an integer from 1 to 30.

### `POST /api/scores`

`Content-Type: application/json`

```json
{
  "name": "Ada",
  "score": 1840,
  "level": 1,
  "timeMs": 42000,
  "lives": 3
}
```

Rules:

- `name`: 1–16 characters, letters, numbers, spaces, dots, dashes, or underscores
- `score`, `level`, `timeMs`, and `lives`: JSON integers, not strings or booleans
- `score`: integer from 0 to 2700. The ruleset maximum is remaining seconds times 10, plus 500 for each life left
- `level`: integer from 1 to 30
- `timeMs`: integer from 0 to 120000
- `lives`: integer from 1 to 3, the lives left when the course was cleared

A saved score returns `201` and the stored row. Invalid input returns `400` with an `error` string. A database failure returns `500` with an `error` string.

The in-game score is remaining seconds times 10, plus 500 for each life left.

### Verify score saving

With the app running:

```bash
curl -sS -X POST http://localhost:3000/api/scores \
  -H 'content-type: application/json' \
  -d '{"name":"Ada","score":1840,"level":1,"timeMs":42000,"lives":3}'

curl -sS 'http://localhost:3000/api/scores?level=1'
```

The POST returns `201` and the stored row. The GET lists that row. Restart the server and GET again: the same score is still there.

```bash
npm run check:scores
```

That script submits a score, lists it, and checks that invalid scores are rejected.

## Rules

- Open the start menu. **Play** starts level 1. **Continue** appears after progress exists and resumes the saved course. **Levels** opens the course list for unlocked, installed levels.
- Clear the ramp and the narrow strip, then roll into the hole. The hole blasts the armadillo up.
- Win, restart, 3 lives, and a 2-minute timer are on the level.
- At 0 lives the run is over.
