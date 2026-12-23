# Level format

Dillo loads courses from data. The engine in `src/game/` builds physics and meshes from a level file. Later levels should add a JSON file and register it in `src/levels/index.ts`. Do not rewrite the engine to add a course.

## Slots

| Slot | Status | File |
| --- | --- | --- |
| 1 | Built: Sunlit Boardwalk | `src/levels/level-01.json` |
| 2–30 | Free | add `src/levels/level-XX.json` and register it |

`LEVEL_SLOT_COUNT` is 30. The score API accepts levels 1 through 30.

## Register a level

1. Copy the shape of `src/levels/level-01.json`.
2. Import the file in `src/levels/index.ts` and add it to `LEVELS`.
3. Run `npm run validate:levels` after updating that script if you add required checks. The runtime validator is `src/game/validateLevel.ts`.

The current game boots level 1. A later worker can add a level select that calls `getLevel(id)`.

## Coordinates

- Units are meters. Y is up.
- Level 1 runs toward −Z. The chase camera sits on the +Z side of the ball.
- `position` is the center of a piece.
- `size` is full width, height, and depth: `[x, y, z]`.
- Rotations are degrees.

## Level object

```json
{
  "id": 2,
  "name": "Course name",
  "timeLimitSec": 120,
  "lives": 3,
  "spawn": [0, 0.7, 2],
  "killY": -6,
  "tuning": {
    "gravity": 18,
    "tiltDegrees": 24,
    "tiltGain": 1,
    "maxSpeed": 9
  },
  "environment": { "fogDensity": 0.018, "sunIntensity": 3.1 },
  "camera": { "distance": 6.4, "height": 3.15 },
  "goal": { "type": "goal", "position": [0, 0, -12], "radius": 0.9 },
  "pieces": []
}
```

`tuning.tiltDegrees` is the phone tilt that maps to full input. Lower values make the ball twitchier. `maxSpeed` caps speed across the course; falling and jump arcs keep their vertical speed. Raise difficulty later with longer courses, higher `maxSpeed`, tighter `tiltDegrees`, narrower strips, and smaller jump landings. Level 30 should be extremely hard. Level 1 stays forgiving: a ramp, then one narrow strip.

Falling below `killY`, touching a `hazard`, or letting `timeLimitSec` reach zero costs one life and resets the ball to `spawn`. At 0 lives the run ends.

## Piece types

The loader already builds every type below.

### `box`, `strip`, `wall`

Solid deck or rail.

```json
{ "type": "box", "position": [0, 0, 0], "size": [3.5, 0.32, 4], "rotationDeg": [0, 0, 0], "material": "oak" }
```

Use `strip` for a narrow deck and `wall` for rails. Both use the same box collider. `material` is one of `oak`, `walnut`, `steel`, `brass`, `rubber`, `hazard`, `boost`, `stone`.

### `ramp`

A pitched box. Negative `pitchDeg` drops the −Z end when `yawDeg` is 0.

```json
{ "type": "ramp", "position": [0, -0.4, -2], "size": [3.5, 0.28, 4.7], "pitchDeg": -12, "yawDeg": 0, "material": "oak" }
```

### `tightrope`

A cylinder laid along its length. Yaw 0 runs along Z. The collider is a capsule with the same radius so the ball can roll on and off the ends.

```json
{ "type": "tightrope", "position": [0, 0, -8], "length": 5, "radius": 0.12, "yawDeg": 0, "material": "steel" }
```

### `loop`

The loader expands a loop into box segments in the local YZ plane, then applies yaw. `startDeg` 0 is the bottom of the circle, and increasing angle climbs toward −Z. A full loop uses 0 to 360. Leave a gap at the bottom for the entry and exit decks, and line those decks up with the lip height `center.y - radius`. The ball rides the inner surface. A loop needs enough speed to crest; raise `maxSpeed` on loop levels. If the bottom gap is wider than the ball and no deck bridges it, the ball falls through.

```json
{ "type": "loop", "center": [0, 2.2, -10], "radius": 2.2, "width": 1.4, "thickness": 0.22, "segments": 28, "startDeg": 18, "endDeg": 342, "yawDeg": 0, "material": "steel" }
```

The bottom of that loop sits at `center.y - radius`. Line the neighboring decks up with that height and with the open gap at the bottom.

### `boost`

A sensor pad. On first contact it adds an impulse along `direction`.

```json
{ "type": "boost", "position": [0, 0.2, -4], "size": [1.4, 0.08, 1.1], "direction": [0, 0.15, -1], "strength": 6, "yawDeg": 0 }
```

### `gravity`

While the ball center is inside the axis-aligned box, world gravity becomes `gravity`. Leaving the box restores the level gravity. Use a positive Y value for an inversion.

```json
{ "type": "gravity", "position": [0, 1, -6], "size": [3, 3, 4], "gravity": [0, 18, 0] }
```

### `hazard`

A sensor. Touching it costs a life. Give either `radius` or `size`.

```json
{ "type": "hazard", "position": [1.3, -0.4, -10], "radius": 0.38 }
```

### `goal`

Also set the level `goal` field. The loader builds the finish trigger from that field. A `goal` entry inside `pieces` is ignored.

```json
{ "type": "goal", "position": [0, -0.2, -14], "radius": 0.9 }
```

## Jumps

Jumps are gaps between solid pieces, usually launched by a `ramp` or a `boost`. There is no separate jump piece. Make the landing shorter and the gap longer as levels rise.

## Authoring notes

- Keep the ball radius at 0.34. A strip narrower than about 0.9 leaves almost no margin.
- Rails are optional. Level 1 uses rails on wide decks and leaves the narrow strip open so falling off is the lesson.
- Support posts under level 1 are visual only and are not part of the level file.
- Unknown piece types fail validation. Add a new mechanic to the engine and to this document before using it in a level file.
