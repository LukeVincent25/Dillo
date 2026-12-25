import { writeFile } from "node:fs/promises";

const DEG = Math.PI / 180;
const WALL_H = 0.78;
const WALL_T = 0.16;
const DECK_H = 0.3;
const RAMP_H = 0.28;
const OVERLAP = 0.08;

const PREV_LENGTH = [
  103.1, 108.5, 114.4, 126.6, 133.5, 137.4, 145.4, 161.6, 170.2, 175.6, 183.8, 189.8, 198.2, 210.8,
  220.6, 228.4, 242.8, 252.6, 261.2, 266.2, 269.9, 273.6, 283.7, 292.3, 300.8, 305.0, 309.1, 322.3,
  329.5, 338.2,
];

const NAMES = [
  "Oak Tray",
  "Copper Switchback",
  "Harbor Gaps",
  "Mill Race",
  "Twin Piers",
  "Rope Walk",
  "Launch Shed",
  "Brass Bend",
  "Loop Drop",
  "Step Falls",
  "Needle Bridge",
  "Counterweight",
  "Crosswind",
  "Switchback Tower",
  "Twin Lines",
  "Gap Relay",
  "Inside Turn",
  "Narrow S",
  "Sky Ladder",
  "Hazard Weave",
  "Corkscrew Ring",
  "Ceiling Gaps",
  "Razor Walk",
  "Triple Drop",
  "Mirror Chamber",
  "Corner Rush",
  "Broken Viaduct",
  "Line and Ring",
  "Last Light",
  "The Long Night",
];

function round(n) {
  return Math.round(n * 1000) / 1000;
}

function round3(v) {
  return v.map(round);
}

function headingDir(heading) {
  const r = heading * DEG;
  return { x: Math.sin(r), z: -Math.cos(r) };
}

function headingRight(heading) {
  const r = heading * DEG;
  return { x: Math.cos(r), z: Math.sin(r) };
}

function yawFor(heading) {
  const h = ((heading % 360) + 360) % 360;
  return h === 180 ? 0 : h === 270 ? 90 : h;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function tuningFor(id) {
  const t = (id - 1) / 29;
  return {
    gravity: round(lerp(16, 18.2, t)),
    tiltDegrees: round(lerp(26.2, 18.4, t)),
    tiltGain: round(lerp(0.92, 1.0, t)),
    maxSpeed: round(lerp(5.7, 9.85, t)),
  };
}

function widthsFor(id) {
  const t = (id - 1) / 29;
  return {
    deck: round(lerp(3.15, 2.45, t)),
    strip: round(lerp(2.05, 1.48, t)),
    pole: round(lerp(0.52, 0.4, Math.max(0, (id - 6) / 24))),
    corner: round(lerp(3.3, 2.7, t)),
    hole: round(lerp(0.62, 0.54, t)),
    gap: round(lerp(1.15, 1.85, t)),
  };
}

class Course {
  constructor(id) {
    this.id = id;
    this.w = widthsFor(id);
    this.pieces = [];
    this.x = 0;
    this.z = 1.6;
    this.yTop = 0;
    this.heading = 0;
    this.path = 0;
    this.turns = 0;
    this.minX = 0;
    this.maxX = 0;
    this.minZ = 1.6;
    this.maxZ = 1.6;
    this.minY = 0;
    this.maxY = 0;
  }

  note(x, z, y) {
    this.minX = Math.min(this.minX, x);
    this.maxX = Math.max(this.maxX, x);
    this.minZ = Math.min(this.minZ, z);
    this.maxZ = Math.max(this.maxZ, z);
    this.minY = Math.min(this.minY, y);
    this.maxY = Math.max(this.maxY, y);
  }

  add(piece) {
    this.pieces.push(piece);
  }

  deckCenterY() {
    return this.yTop - DECK_H / 2;
  }

  emitBox(type, x, y, z, size, material, rotationDeg) {
    const piece = {
      type,
      position: round3([x, y, z]),
      size: round3(size),
      material,
    };
    if (rotationDeg && rotationDeg.some((n) => Math.abs(n) > 0.001)) piece.rotationDeg = round3(rotationDeg);
    this.add(piece);
    const yaw = rotationDeg?.[1] ?? 0;
    const hx = Math.abs(Math.cos(yaw * DEG)) * (size[0] / 2) + Math.abs(Math.sin(yaw * DEG)) * (size[2] / 2);
    const hz = Math.abs(Math.sin(yaw * DEG)) * (size[0] / 2) + Math.abs(Math.cos(yaw * DEG)) * (size[2] / 2);
    this.note(x - hx, z - hz, y - size[1] / 2);
    this.note(x + hx, z + hz, y + size[1] / 2);
  }

  emitWalls(cx, cz, length, width, yaw, pitch = 0, yTop = this.yTop) {
    const right = headingRight(this.heading);
    const wallY = yTop + WALL_H / 2 - 0.03;
    for (const side of [-1, 1]) {
      const ox = right.x * side * (width / 2 + WALL_T / 2);
      const oz = right.z * side * (width / 2 + WALL_T / 2);
      this.emitBox(
        "wall",
        cx + ox,
        wallY,
        cz + oz,
        [WALL_T, WALL_H, Math.max(0.4, length - 0.04)],
        "walnut",
        [pitch, yaw, 0],
      );
    }
  }

  startPad() {
    this.emitBox("box", 0, -0.15, 1.6, [3.3, DECK_H, 4.2], "oak");
    this.emitWalls(0, 1.6, 4.2, 3.3, 0);
    this.x = 0;
    this.z = 1.6 - 2.1;
    this.heading = 0;
    this.yTop = 0;
    this.path += 4.2;
  }

  advance(length) {
    const d = headingDir(this.heading);
    this.x += d.x * length;
    this.z += d.z * length;
    this.path += length;
  }

  deck(length, opts = {}) {
    const width = opts.width ?? (opts.open ? this.w.strip : this.w.deck);
    const walls = opts.walls ?? !opts.open;
    const material = opts.material ?? (opts.open ? "walnut" : "oak");
    const type = opts.open ? "strip" : "box";
    const yaw = yawFor(this.heading);
    const d = headingDir(this.heading);
    const use = length + OVERLAP;
    const cx = this.x + d.x * (length / 2);
    const cz = this.z + d.z * (length / 2);
    this.emitBox(type, cx, this.deckCenterY(), cz, [width, DECK_H, use], material, [0, yaw, 0]);
    if (walls) this.emitWalls(cx, cz, use, width, yaw);
    this.advance(length);
  }

  ramp(run, drop, opts = {}) {
    const width = opts.width ?? this.w.deck;
    const walls = opts.walls ?? true;
    const yaw = yawFor(this.heading);
    const pitch = (-Math.atan2(drop, run) * 180) / Math.PI;
    const slope = Math.hypot(run, drop);
    const d = headingDir(this.heading);
    const cx = this.x + d.x * (run / 2);
    const cz = this.z + d.z * (run / 2);
    const cy = this.yTop - drop / 2 - (RAMP_H / 2) * Math.cos(pitch * DEG);
    this.add({
      type: "ramp",
      position: round3([cx, cy, cz]),
      size: round3([width, RAMP_H, slope + OVERLAP]),
      pitchDeg: round(pitch),
      yawDeg: yaw,
      material: "oak",
    });
    this.note(cx - width, cz - run, cy - 0.4);
    this.note(cx + width, cz + run, cy + 0.4);
    if (walls) this.emitWalls(cx, cz, slope, width, yaw, pitch, this.yTop - drop / 2);
    this.advance(run);
    this.yTop -= drop;
  }

  corner(opts = {}) {
    const size = opts.size ?? this.w.corner;
    const walls = opts.walls ?? true;
    const headingOut = opts.headingOut ?? this.heading;
    this.emitBox("box", this.x, this.deckCenterY(), this.z, [size, DECK_H, size], "oak");
    if (walls) this.emitCornerWalls(this.x, this.z, size, this.heading, headingOut);
    this.path += size * 0.35;
  }

  emitCornerWalls(cx, cz, size, headingIn, headingOut) {
    const open = new Set([(headingIn + 180) % 360, headingOut]);
    const half = size / 2 + WALL_T / 2;
    const wallY = this.yTop + WALL_H / 2 - 0.03;
    const faces = [
      { heading: 0, x: cx, z: cz - half, size: [size + WALL_T, WALL_H, WALL_T] },
      { heading: 180, x: cx, z: cz + half, size: [size + WALL_T, WALL_H, WALL_T] },
      { heading: 90, x: cx + half, z: cz, size: [WALL_T, WALL_H, size + WALL_T] },
      { heading: 270, x: cx - half, z: cz, size: [WALL_T, WALL_H, size + WALL_T] },
    ];
    for (const face of faces) {
      if (open.has(face.heading)) continue;
      this.emitBox("wall", face.x, wallY, face.z, face.size, "walnut");
    }
  }

  leaveCorner() {
    const size = this.w.corner;
    const d = headingDir(this.heading);
    const leave = size / 2 - 0.02;
    this.x += d.x * leave;
    this.z += d.z * leave;
  }

  turnLeft(opts = {}) {
    const headingOut = (this.heading + 270) % 360;
    this.corner({ ...opts, headingOut });
    this.heading = headingOut;
    this.turns += 1;
    this.leaveCorner();
  }

  turnRight(opts = {}) {
    const headingOut = (this.heading + 90) % 360;
    this.corner({ ...opts, headingOut });
    this.heading = headingOut;
    this.turns += 1;
    this.leaveCorner();
  }

  recenter() {
    this.turnUntil(0);
    if (Math.abs(this.x) < 2.8) return;
    // Step forward before folding back so the return lane clears the lane we left.
    this.deck(Math.max(4.8, this.w.deck + 1.8), { walls: true });
    this.turnUntil(this.x > 0 ? 270 : 90);
    this.deck(Math.abs(this.x), { walls: true });
    this.turnUntil(0);
  }

  pole(length) {
    const radius = this.w.pole;
    const yaw = yawFor(this.heading);
    const d = headingDir(this.heading);
    const cx = this.x + d.x * (length / 2);
    const cz = this.z + d.z * (length / 2);
    this.add({
      type: "tightrope",
      position: round3([cx, this.yTop - radius, cz]),
      length: round(length),
      radius: round(radius),
      yawDeg: yaw,
      material: "walnut",
    });
    this.note(cx - length, cz - length, this.yTop - radius * 2);
    this.note(cx + length, cz + length, this.yTop);
    this.advance(length);
  }

  rampJump(distance, landing = 2.6) {
    const rise = 0.52;
    this.ramp(3.4, -rise, { walls: false, width: this.w.deck });
    this.advance(distance);
    this.yTop -= 0.1;
    this.deck(landing, { walls: true, width: this.w.deck + 0.2 });
  }

  boost() {
    const d = headingDir(this.heading);
    this.add({
      type: "boost",
      position: round3([this.x - d.x * 0.7, this.yTop + 0.05, this.z - d.z * 0.7]),
      size: [1.35, 0.08, 1.05],
      direction: round3([d.x, 0.12, d.z]),
      strength: round(5.2 + this.id * 0.06),
      yawDeg: yawFor(this.heading),
    });
  }

  hazardSide() {
    const right = headingRight(this.heading);
    const side = this.turns % 2 === 0 ? 1 : -1;
    this.add({
      type: "hazard",
      position: round3([
        this.x - headingDir(this.heading).x * 1.4 + right.x * side * 0.55,
        this.yTop + 0.28,
        this.z - headingDir(this.heading).z * 1.4 + right.z * side * 0.55,
      ]),
      radius: 0.28,
    });
  }

  gravity(length) {
    const d = headingDir(this.heading);
    const yaw = yawFor(this.heading);
    const cx = this.x + d.x * (length / 2);
    const cz = this.z + d.z * (length / 2);
    const alongX = yaw === 90;
    this.add({
      type: "gravity",
      position: round3([cx, this.yTop + 1.1, cz]),
      size: alongX ? [length + 0.4, 2.4, this.w.deck + 0.6] : [this.w.deck + 0.6, 2.4, length + 0.4],
      gravity: [0, 18, 0],
    });
  }

  loop() {
    if (this.heading !== 0) this.turnUntil(0);
    const radius = 2.15;
    const width = Math.max(1.55, this.w.deck - 0.7);
    this.deck(2.2, { walls: true });
    this.boost();
    const cz = this.z - radius;
    this.add({
      type: "loop",
      center: round3([this.x, this.yTop + radius, cz]),
      radius,
      width: round(width),
      thickness: 0.22,
      segments: 28,
      startDeg: 18,
      endDeg: 342,
      yawDeg: 0,
      material: "steel",
    });
    this.note(this.x - width, cz - radius, this.yTop);
    this.note(this.x + width, cz + radius, this.yTop + radius * 2);
    this.z -= radius * 2;
    this.path += Math.PI * radius;
    this.deck(2.2, { walls: true });
  }

  turnUntil(target) {
    const goal = ((target % 360) + 360) % 360;
    let guard = 0;
    while (this.heading !== goal && guard < 4) {
      const rightDelta = (goal - this.heading + 360) % 360;
      if (rightDelta === 90 || rightDelta === 180) this.turnRight({ walls: true });
      else this.turnLeft({ walls: true });
      guard += 1;
    }
  }

  sCurve(span = 5.4) {
    this.turnUntil(0);
    this.deck(span * 0.45, { walls: true });
    this.turnRight({ walls: false, size: this.w.corner });
    this.deck(span * 0.5, { open: true, walls: false });
    this.turnLeft({ walls: false });
    this.deck(span * 0.45, { walls: true });
    this.turnLeft({ walls: false });
    this.deck(span * 0.5, { open: true, walls: false });
    this.turnRight({ walls: true });
    this.deck(span * 0.4, { walls: true });
  }

  switchback(lane = 5.4) {
    this.turnUntil(0);
    this.deck(4.6, { walls: true });
    this.turnRight();
    this.deck(lane, { open: this.id > 8, walls: this.id <= 8 });
    this.turnRight();
    this.deck(Math.max(5.4, this.w.deck + 2.2), { walls: true });
    this.turnLeft();
    this.deck(lane, { open: this.id > 10, walls: this.id <= 10 });
    this.turnLeft();
    this.deck(4.4, { walls: true });
  }

  lBend(dir, after = 4.6) {
    this.turnUntil(0);
    this.deck(4.2, { walls: true });
    if (dir === "left") this.turnLeft({ walls: this.id < 12 });
    else this.turnRight({ walls: this.id < 12 });
    this.deck(after, { open: this.id > 4, walls: this.id <= 4 });
    if (dir === "left") this.turnRight({ walls: true });
    else this.turnLeft({ walls: true });
  }

  finish() {
    this.turnUntil(0);
    if (Math.abs(this.x) > 0.8) {
      this.turnUntil(this.x > 0 ? 270 : 90);
      this.deck(Math.abs(this.x), { walls: true });
      this.turnUntil(0);
    }
    const targetZ = 1.95 - PREV_LENGTH[this.id - 1] - 2.4;
    while (this.z - 6 > targetZ) {
      const remain = this.z - targetZ;
      this.deck(Math.min(8.4, Math.max(2.4, remain - 5.4)), { walls: true });
    }
    this.deck(2.2, { walls: true, width: 2.7 });
    const holeR = this.w.hole;
    const pad = 3.5;
    const z = this.z - pad / 2;
    const y = this.deckCenterY();
    const side = (2.7 - holeR * 2) / 2;
    this.emitBox("box", this.x - (holeR + side / 2), y, z, [side, DECK_H, pad], "oak");
    this.emitBox("box", this.x + (holeR + side / 2), y, z, [side, DECK_H, pad], "oak");
    this.emitBox("box", this.x, y, z + holeR + 0.55, [holeR * 2, DECK_H, 1.1], "oak");
    this.emitBox("box", this.x, y, z - holeR - 0.55, [holeR * 2, DECK_H, 1.1], "oak");
    this.emitWalls(this.x, z, pad, 2.7, 0);
    this.emitBox("wall", this.x, this.yTop + WALL_H / 2 - 0.03, z - pad / 2 - WALL_T / 2, [2.86, WALL_H, WALL_T], "walnut");
    this.goal = {
      type: "goal",
      shape: "hole",
      position: round3([this.x, this.yTop, z]),
      radius: holeR,
      depth: 1.15,
      blast: 14,
    };
    this.z = z;
    this.path += pad;
  }
}

function playOpening(c) {
  const id = c.id;
  c.startPad();
  c.deck(1.8, { walls: true });
  c.ramp(3.8, 0.42, { walls: true });
  c.deck(1.6, { walls: true });

  if (id === 1) {
    c.lBend("left", 5.2);
    c.deck(4.4, { open: true, walls: false });
    c.lBend("right", 5.0);
    c.sCurve(5.6);
    c.recenter();
    return;
  }
  if (id === 2) {
    c.switchback(6.4);
    c.lBend("left", 5.4);
    c.ramp(4.2, 0.4);
    return;
  }
  if (id === 3) {
    c.lBend("right", 5.0);
    c.deck(2.2, { walls: true });
    c.rampJump(c.w.gap, 2.6);
    c.lBend("left", 4.6);
    c.rampJump(c.w.gap + 0.15, 2.5);
    return;
  }
  if (id === 4) {
    c.sCurve(6.4);
    c.ramp(5.0, 0.7);
    c.sCurve(6.0);
    return;
  }
  if (id === 5) {
    c.lBend("left", 4.8);
    c.deck(5.5, { open: true, walls: false, width: c.w.strip });
    c.lBend("right", 4.8);
    c.deck(5.2, { open: true, walls: false, width: c.w.strip + 0.08 });
    c.hazardSide();
    return;
  }
  if (id === 6) {
    c.lBend("right", 4.4);
    c.deck(1.8, { walls: true });
    c.pole(5.6);
    c.deck(2.0, { walls: true });
    c.turnLeft();
    c.pole(5.2);
    c.deck(2.0, { walls: true });
    c.turnRight();
    return;
  }
  if (id === 7) {
    c.lBend("left", 4.2);
    c.boost();
    c.rampJump(c.w.gap + 0.2, 2.6);
    c.turnRight();
    c.deck(3.4, { walls: true });
    c.boost();
    c.rampJump(c.w.gap + 0.25, 2.5);
    return;
  }
  if (id === 8) {
    c.turnLeft();
    c.deck(6.4, { walls: true });
    c.turnRight();
    c.deck(5.2, { open: true, walls: false });
    c.turnRight();
    c.deck(6.0, { walls: true });
    c.turnLeft();
    c.ramp(4.4, 0.45);
    return;
  }
  if (id === 9) {
    c.lBend("left", 4.6);
    c.loop();
    c.ramp(3.6, 0.8, { walls: false });
    c.deck(2.4, { walls: true });
    return;
  }
  if (id === 10) {
    c.ramp(4.0, 0.7);
    c.turnRight();
    c.ramp(4.0, 0.7);
    c.turnLeft();
    c.ramp(4.2, 0.75);
    c.deck(3.0, { open: true, walls: false });
    return;
  }
  if (id === 11) {
    c.lBend("right", 4.0);
    c.pole(6.0);
    c.deck(1.8, { walls: true });
    c.hazardSide();
    c.turnLeft();
    c.pole(5.6);
    c.deck(1.8, { walls: true });
    return;
  }
  if (id === 12) {
    c.sCurve(6.2);
    c.gravity(6.5);
    c.deck(6.5, { walls: false, open: true });
    c.lBend("left", 4.4);
    return;
  }
  if (id === 13) {
    c.sCurve(6.8);
    c.hazardSide();
    c.boost();
    c.deck(4.0, { open: true, walls: false });
    c.lBend("right", 4.2);
    return;
  }
  if (id === 14) {
    c.switchback(7.4);
    c.ramp(4.0, -0.55);
    c.switchback(7.0);
    return;
  }
  if (id === 15) {
    c.lBend("left", 3.8);
    c.pole(5.8);
    c.deck(2.0, { walls: true });
    c.turnRight();
    c.deck(4.2, { open: true, walls: false });
    c.pole(5.4);
    c.deck(1.8, { walls: true });
    return;
  }
  if (id === 16) {
    c.turnRight();
    c.rampJump(c.w.gap, 2.3);
    c.turnLeft();
    c.boost();
    c.rampJump(c.w.gap + 0.2, 2.2);
    c.turnRight();
    c.rampJump(c.w.gap + 0.1, 2.3);
    return;
  }
  if (id === 17) {
    c.turnLeft({ walls: false });
    c.deck(3.6, { open: true, walls: false });
    c.turnLeft({ walls: false });
    c.loop();
    c.lBend("right", 4.0);
    return;
  }
  if (id === 18) {
    c.sCurve(7.0);
    c.sCurve(6.6);
    c.deck(4.4, { open: true, walls: false });
    return;
  }
  if (id === 19) {
    c.ramp(4.2, -0.7);
    c.turnLeft();
    c.ramp(4.2, -0.65);
    c.turnRight();
    c.ramp(4.4, 0.5);
    c.deck(3.2, { open: true, walls: false });
    return;
  }
  if (id === 20) {
    c.sCurve(6.4);
    c.hazardSide();
    c.deck(5.0, { open: true, walls: false });
    c.hazardSide();
    c.lBend("left", 4.4);
    return;
  }
  if (id === 21) {
    c.lBend("right", 4.0);
    c.loop();
    c.sCurve(5.8);
    return;
  }
  if (id === 22) {
    c.turnLeft();
    c.gravity(6.2);
    c.deck(6.2, { open: true, walls: false });
    c.turnRight();
    c.rampJump(c.w.gap, 2.3);
    c.gravity(5.4);
    c.deck(5.4, { walls: true });
    return;
  }
  if (id === 23) {
    c.lBend("left", 3.6);
    c.pole(6.2);
    c.deck(1.7, { walls: true });
    c.turnRight();
    c.pole(5.8);
    c.deck(1.7, { walls: true });
    c.sCurve(5.6);
    return;
  }
  if (id === 24) {
    c.ramp(3.8, 0.85, { walls: false });
    c.turnRight();
    c.ramp(3.8, 0.85, { walls: false });
    c.turnLeft();
    c.ramp(4.0, 0.9, { walls: false });
    c.deck(2.6, { walls: true });
    return;
  }
  if (id === 25) {
    c.sCurve(6.5);
    c.gravity(5.8);
    c.deck(5.8, { open: true, walls: false });
    c.sCurve(6.2);
    return;
  }
  if (id === 26) {
    for (let i = 0; i < 4; i++) {
      c.deck(3.6, { walls: i % 2 === 0 });
      if (i % 2 === 0) c.turnLeft({ walls: false });
      else c.turnRight({ walls: false });
    }
    return;
  }
  if (id === 27) {
    c.lBend("right", 3.8);
    c.rampJump(c.w.gap + 0.2, 2.2);
    c.pole(5.6);
    c.deck(1.8, { walls: true });
    c.turnLeft();
    c.rampJump(c.w.gap, 2.2);
    return;
  }
  if (id === 28) {
    c.pole(5.8);
    c.deck(1.8, { walls: true });
    c.lBend("left", 4.0);
    c.loop();
    return;
  }
  if (id === 29) {
    c.switchback(6.8);
    c.pole(5.4);
    c.deck(1.8, { walls: true });
    c.loop();
    return;
  }
  c.switchback(7.2);
  c.pole(5.6);
  c.deck(1.7, { walls: true });
  c.loop();
  c.sCurve(6.0);
  c.rampJump(c.w.gap + 0.25, 2.2);
  c.recenter();
}

function fillUntilLong(c) {
  let motif = 0;
  const targetZ = 1.95 - PREV_LENGTH[c.id - 1];
  const extraMotifs = 4 + Math.floor(c.id / 4);
  while (motif < extraMotifs && c.z > targetZ + 26) {
    c.recenter();
    const kind = (motif + c.id) % 6;
    if (kind === 0) c.lBend(motif % 2 === 0 ? "left" : "right", 4.0 + (c.id % 3) * 0.15);
    else if (kind === 1) c.sCurve(5.0 + (c.id % 4) * 0.1);
    else if (kind === 2) {
      c.ramp(3.8, c.yTop > -1.6 ? 0.3 : -0.26, { walls: true });
      c.deck(2.8, { open: c.id > 3, walls: c.id <= 3 });
    } else if (kind === 3 && c.id >= 6) {
      c.deck(1.5, { walls: true });
      c.pole(4.5 + (c.id % 3) * 0.2);
      c.deck(1.7, { walls: true });
    } else if (kind === 3) {
      c.switchback(4.8 + (c.id % 3) * 0.2);
    } else if (kind === 4) {
      c.deck(3.8, { walls: true });
      c.turnRight({ walls: c.id < 10 });
      c.deck(3.6, { open: true, walls: false });
      c.turnLeft({ walls: true });
    } else {
      c.switchback(5.0 + (c.id % 3) * 0.16);
    }
    motif += 1;
  }
  c.recenter();
  c.deck(3.2, { open: true, walls: false });
  while (c.z > targetZ + 10) {
    const remain = c.z - targetZ;
    c.deck(Math.min(6.4, Math.max(2.8, remain - 8)), { walls: true });
    if (c.z > targetZ + 20) {
      c.lBend(c.turns % 2 === 0 ? "left" : "right", 3.4);
      c.recenter();
    }
  }
}

function trayFrom(course) {
  const pad = 0.85;
  const minX = course.minX - pad;
  const maxX = course.maxX + pad;
  const minZ = Math.min(course.minZ, course.goal.position[2]) - pad;
  const maxZ = Math.max(4.32, course.maxZ + 0.55);
  const floorY = course.minY - 1.25;
  const rimTop = 0.34;
  return {
    minX: round(minX),
    maxX: round(maxX),
    minZ: round(minZ),
    maxZ: round(maxZ),
    floorY: round(floorY),
    rimHeight: round(rimTop - floorY),
    thickness: 0.22,
  };
}

function cameraFor(id) {
  return {
    distance: round(8.8 + id * 0.04),
    height: round(6.2 + id * 0.023),
  };
}

function buildLevel(id) {
  const course = new Course(id);
  playOpening(course);
  course.recenter();
  fillUntilLong(course);
  course.finish();
  const tray = trayFrom(course);
  const camera = cameraFor(id);
  const spawn = [0, 0.72, 1.95];
  const level = {
    id,
    name: NAMES[id - 1],
    timeLimitSec: 120,
    lives: 3,
    spawn,
    killY: round(tray.floorY + 0.25),
    tuning: tuningFor(id),
    environment: {
      fogDensity: round(0.006 + id * 0.00012),
      sunIntensity: round(2.02 + (id % 5) * 0.04),
    },
    camera,
    tray,
    goal: course.goal,
    pieces: course.pieces,
  };
  return { level, path: course.path, turns: course.turns, poles: course.pieces.filter((p) => p.type === "tightrope").length };
}

function startViewOk(level) {
  const spawn = level.spawn;
  const distance = level.camera.distance;
  const height = level.camera.height;
  const camY = spawn[1] + height;
  const camZ = spawn[2] + distance;
  const rimTop = level.tray.floorY + level.tray.rimHeight + 0.06;
  const rimZ = level.tray.maxZ + level.tray.thickness / 2;
  const ballBottom = spawn[1] - 0.34;
  const sight = camY + (ballBottom - camY) * ((rimZ - camZ) / (spawn[2] - camZ));
  return sight > rimTop + 0.45;
}

const built = [];
for (let id = 1; id <= 30; id++) {
  const result = buildLevel(id);
  if (id > 1) {
    const prev = built[id - 2].level;
    const prevSpeed = prev.tuning.maxSpeed;
    if (!(result.level.tuning.maxSpeed > prevSpeed)) {
      result.level.tuning.maxSpeed = round(prevSpeed + 0.12);
    }
    const prevLen = prev.spawn[2] - prev.goal.position[2];
    const len = result.level.spawn[2] - result.level.goal.position[2];
    if (!(len > prevLen)) {
      throw new Error(`level ${id} Z length ${len} is not longer than ${prevLen}`);
    }
  }
  if (!startViewOk(result.level)) {
    throw new Error(`level ${id} start view blocked`);
  }
  built.push(result);
  const file = `src/levels/level-${String(id).padStart(2, "0")}.json`;
  await writeFile(file, `${JSON.stringify(result.level, null, 2)}\n`);
  console.log(
    `level ${id} path=${result.path.toFixed(1)} z=${(result.level.spawn[2] - result.level.goal.position[2]).toFixed(1)} turns=${result.turns} poles=${result.poles} pieces=${result.level.pieces.length} trayX=${(result.level.tray.maxX - result.level.tray.minX).toFixed(1)}`,
  );
}
