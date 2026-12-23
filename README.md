# Dillo

Dillo is a mobile marble game. The player is a rolled-up armadillo. The only play control is tilting the phone. The course is data-driven so later levels can add new layouts without rewriting the engine.

## Stack

- **Next.js and React** serve the game page and the score API from one app.
- **Three.js** draws the course with physically based materials, a sky, image-based lighting, and shadows.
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

Level 1 is `src/levels/level-01.json`. Slots 2–30 are free. See [LEVELS.md](LEVELS.md).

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

## Run on a phone

1. Publish or otherwise serve the app over HTTPS. iPhone motion access requires a secure context.
2. Open the published URL on the phone.
3. Tap **Play**, or **Continue** if this phone already has progress. On iPhone, allow motion and orientation when asked.
4. Hold the phone in a comfortable resting tilt. That pose is the neutral point. Tilt to roll.
5. Reach the brass goal before the two-minute timer ends. You have 3 lives. Falling off, touching a hazard, or running out of time costs a life.

There are no on-screen arrows, d-pad, joystick, or arrow buttons.

Phone browsers cannot open this machine's localhost. Use the published HTTPS URL for a real gyroscope check.

## Score API

Scores persist in the `scores` table.

### `GET /api/scores?level=1`

Returns the top 10 scores for that level, highest first.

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
- `score`: integer from 0 to 100000, and no higher than the level ruleset allows
- `level`: integer from 1 to 30
- `timeMs`: integer from 0 to 120000
- `lives`: integer from 1 to 3, the lives left when the course was cleared

A saved score returns `201` and the stored row. Invalid input returns `400` with an `error` string.

The in-game score is remaining seconds times 10, plus 500 for each life left.

## Rules

- Open the start menu. **Play** starts level 1. **Continue** appears after progress exists and resumes the saved course. **Levels** opens the course list for unlocked, installed levels.
- Clear the ramp and the narrow strip, then roll into the goal.
- Win, restart, 3 lives, and a 2-minute timer are on the level.
- At 0 lives the run is over.
