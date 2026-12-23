# Level format

Dillo loads courses from data. The engine in `src/game/` builds physics and meshes from a level file. Later levels should add a JSON file and register it in `src/levels/index.ts`. Do not rewrite the engine to add a course.

## Slots

| Slot | Status | File |
| --- | --- | --- |
| 1 | Built: Oak Tray | `src/levels/level-01.json` |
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
  "goal": { "type": "goal", "shape": "hole", "position": [0, 0, -12], "radius": 0.56, "depth": 1.15, "blast": 12 },
  "tray": { "minX": -2.3, "maxX": 2.3, "minZ": -14, "maxZ": 4, "floorY": -2.2, "rimHeight": 2.6, "thickness": 0.22 },
  "pieces": []
}
```

`tuning.tiltDegrees` is the phone tilt that maps to full input. Lower values make the ball twitchier. `maxSpeed` caps linear speed. Raise difficulty later with longer courses, higher `maxSpeed`, tighter `tiltDegrees`, narrower strips, and smaller jump landings. Level 30 should be extremely hard. Level 1 stays forgiving: a ramp, then one narrow strip.

Falling below `killY`, touching a `hazard`, or letting `timeLimitSec` reach zero costs one life and resets the ball to `spawn`. At 0 lives the run ends.

### `tray`

Level 1 is a wooden labyrinth box. `tray` builds the tray floor and the raised wooden rim around the course. The engine also stands that tray on a table. `minX`, `maxX`, `minZ`, and `maxZ` are the inner edges of the box. `floorY` is the top of the tray floor. `rimHeight` is how far the rim rises above that floor. `thickness` is the wood thickness. Leave the rim outside the course walls. If the ball drops onto the tray floor, and it is not in the goal hole, the run loses a life.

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

A cylinder laid along its length. Yaw 0 runs along Z.

```json
{ "type": "tightrope", "position": [0, 0, -8], "length": 5, "radius": 0.12, "yawDeg": 0, "material": "steel" }
```

### `loop`

The loader expands a loop into box segments in the local YZ plane, then applies yaw. `startDeg` 0 is the bottom of the circle. A full loop uses 0 to 360.

```json
{ "type": "loop", "center": [0, 2.2, -10], "radius": 2.2, "width": 1.4, "thickness": 0.22, "segments": 28, "startDeg": 200, "endDeg": 520, "yawDeg": 0, "material": "steel" }
```

Leave an entry and exit gap by choosing the angle span, and line the neighboring decks up with the segment ends.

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

The finish is a hole in the ground. Set the level `goal` field. The loader builds the hole, the shaft, and the finish sensor from that field. A `goal` entry inside `pieces` is ignored. After the armadillo drops in, the hole blasts it upward.

`position` is the center of the opening, and `position[1]` is the deck surface. `radius` is the hole radius and must be wider than the armadillo, whose radius is 0.34. `depth` is how far the shaft drops. `blast` is the upward launch speed after the ball falls in. The finish stays a hole in the ground. It is not a ring.

Leave an opening in the deck under the hole. A solid box across the finish will stop the ball from dropping in. Level 1 splits the end deck into boards around the hole.

```json
{ "type": "goal", "shape": "hole", "position": [0, 0, -14], "radius": 0.56, "depth": 1.15, "blast": 12 }
```

The ball wins only after it has dropped into the hole and been blasted upward.

## Jumps

Jumps are gaps between solid pieces, usually launched by a `ramp` or a `boost`. There is no separate jump piece. Make the landing shorter and the gap longer as levels rise.

## Authoring notes

- Keep the ball radius at 0.34. A strip narrower than about 0.9 leaves almost no margin.
- Rails are optional. Level 1 uses rails on wide decks and leaves the narrow strip open so falling off is the lesson.
- Support posts under level 1 are visual only and are not part of the level file.
- Unknown piece types fail validation. Add a new mechanic to the engine and to this document before using it in a level file.
