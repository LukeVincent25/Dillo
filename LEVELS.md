# Level format

Dillo loads courses from data. The engine in `src/game/` builds physics and meshes from a level file. Later levels should add a JSON file and register it in `src/levels/index.ts`. Do not rewrite the engine to add a course.

## Slots

| Slot | Status | File |
| --- | --- | --- |
| 1 | Built: Oak Tray | `src/levels/level-01.json` |
| 2 | Built: Copper Switchback | `src/levels/level-02.json` |
| 3 | Built: Harbor Gaps | `src/levels/level-03.json` |
| 4 | Built: Mill Race | `src/levels/level-04.json` |
| 5 | Built: Twin Piers | `src/levels/level-05.json` |
| 6 | Built: Rope Walk | `src/levels/level-06.json` |
| 7 | Built: Launch Shed | `src/levels/level-07.json` |
| 8 | Built: Brass Bend | `src/levels/level-08.json` |
| 9 | Built: Loop Drop | `src/levels/level-09.json` |
| 10 | Built: Step Falls | `src/levels/level-10.json` |
| 11 | Built: Needle Bridge | `src/levels/level-11.json` |
| 12 | Built: Counterweight | `src/levels/level-12.json` |
| 13 | Built: Crosswind | `src/levels/level-13.json` |
| 14 | Built: Switchback Tower | `src/levels/level-14.json` |
| 15 | Built: Twin Lines | `src/levels/level-15.json` |
| 16 | Built: Gap Relay | `src/levels/level-16.json` |
| 17 | Built: Inside Turn | `src/levels/level-17.json` |
| 18 | Built: Narrow S | `src/levels/level-18.json` |
| 19 | Built: Sky Ladder | `src/levels/level-19.json` |
| 20 | Built: Hazard Weave | `src/levels/level-20.json` |
| 21 | Built: Corkscrew Ring | `src/levels/level-21.json` |
| 22 | Built: Ceiling Gaps | `src/levels/level-22.json` |
| 23 | Built: Razor Walk | `src/levels/level-23.json` |
| 24 | Built: Triple Drop | `src/levels/level-24.json` |
| 25 | Built: Mirror Chamber | `src/levels/level-25.json` |
| 26 | Built: Corner Rush | `src/levels/level-26.json` |
| 27 | Built: Broken Viaduct | `src/levels/level-27.json` |
| 28 | Built: Line and Ring | `src/levels/level-28.json` |
| 29 | Built: Last Light | `src/levels/level-29.json` |
| 30 | Built: The Long Night | `src/levels/level-30.json` |

`LEVEL_SLOT_COUNT` is 30. The score API accepts levels 1 through 30.

## Register a level

1. Copy the shape of `src/levels/level-01.json`.
2. Import the file in `src/levels/index.ts` and add it to `LEVELS`.
3. Run `npm run validate:levels` after updating that script if you add required checks. The runtime validator is `src/game/validateLevel.ts`.

Opening the game boots level 1 through `getLevel(id)`. Later courses open after a clear.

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

`tuning.tiltDegrees` is the phone tilt that maps to full input. Lower values make the ball twitchier. `maxSpeed` caps speed across the course; falling and jump arcs keep their vertical speed. Raise difficulty later with longer courses, higher `maxSpeed`, tighter `tiltDegrees`, narrower strips, and smaller jump landings. Courses turn: left and right corners, L-bends, S-curves, and switchbacks, with ramps and distinct set-pieces. Do not lay a level out as a straight corridor. Level 30 should be hard. Level 1 stays forgiving: a ramp, a turn, then one open strip.

Falling below `killY`, touching a `hazard`, or letting `timeLimitSec` reach zero costs one life and resets the ball to `spawn`. At 0 lives the run ends and the run score is saved. A course clear does not save a score.

### `tray`

Every course sits in a wooden labyrinth box. `tray` builds the tray floor and the raised wooden rim around the course. Courses get longer from level 1 to level 30. The engine also stands that tray on a table. `minX`, `maxX`, `minZ`, and `maxZ` are the inner edges of the box. `floorY` is the top of the tray floor. `rimHeight` is how far the rim rises above that floor. `thickness` is the wood thickness. Leave the rim outside the course walls. If the ball drops onto the tray floor, and it is not in the goal hole, the run loses a life.

## Piece types

The loader already builds every type below.

### `box`, `strip`, `wall`

Solid deck or rail.

```json
{ "type": "box", "position": [0, 0, 0], "size": [3.5, 0.32, 4], "rotationDeg": [0, 0, 0], "material": "oak" }
```

Use `strip` for a narrow deck and `wall` for rails. Both use the same box collider. `material` is one of `oak`, `walnut`, `steel`, `brass`, `rubber`, `hazard`, `boost`, `stone`.

### `ramp`

A pitched box. Negative `pitchDeg` drops the forward end. `yawDeg` turns the ramp so the same pitch works on a left or right run.

```json
{ "type": "ramp", "position": [0, -0.4, -2], "size": [3.5, 0.28, 4.7], "pitchDeg": -12, "yawDeg": 0, "material": "oak" }
```

### `tightrope`

A cylinder laid along its length. Yaw 0 runs along Z. The collider is a capsule with the same radius so the ball can roll on and off the ends.

```json
{ "type": "tightrope", "position": [0, 0, -8], "length": 5, "radius": 0.46, "yawDeg": 0, "material": "walnut" }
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

The finish is a hole in the ground. Set the level `goal` field. The loader builds the hole, the shaft, and the finish sensor from that field. A `goal` entry inside `pieces` is ignored. After the armadillo drops in, the hole blasts it upward.

`position` is the center of the opening, and `position[1]` is the deck surface. `radius` is the hole radius and must be wider than the armadillo, whose radius is 0.34. `depth` is how far the shaft drops. `blast` is the upward launch speed after the ball falls in. The finish stays a hole in the ground. It is not a ring.

Leave an opening in the deck under the hole. A solid box across the finish will stop the ball from dropping in. Level 1 splits the end deck into boards around the hole.

```json
{ "type": "goal", "shape": "hole", "position": [0, 0, -14], "radius": 0.56, "depth": 1.15, "blast": 12 }
```

The ball finishes only after it drops into the hole and is blasted up out of the tray and into the sky. After that skyward launch, the run continues into the next level. The last level shows the clear screen. The blast shows no message. During normal play, the tray rim and tall walls still keep the ball on the course. Levels 2–30 already cut that hole into the last deck.

## Jumps

A jump always starts on a ramp. Never leave a bare gap between two flat planks. The ball climbs or drops a ramp, leaves the lip, and lands on the next deck. A boost may sit on the ramp approach. Make the landing shorter and the air gap longer as levels rise.

## Authoring notes

- Keep the ball radius at 0.34. Balance poles stay wide enough for phone tilt: about 0.52 radius early and no thinner than about 0.40 late. Open strips stay near 2.05 early and about 1.48 late.
- Rails are optional. Level 1 uses rails on wide decks and leaves the narrow strip open so falling off is the lesson. Those level 1 walls are at least as tall as the armadillo, 0.68.
- Levels 2–30 sit inside a wooden marble-maze tray with a raised walnut rim. The course, tray, and rim use oak or walnut. Falling off the course still drops below `killY` and costs a life.
- Level 1 sits in a wooden tray on a table. The tray floor and raised rim come from the `tray` field.
- Unknown piece types fail validation. Add a new mechanic to the engine and to this document before using it in a level file.
