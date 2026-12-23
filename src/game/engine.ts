import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { getLevel } from "@/levels";
import { createArmadillo } from "./armadillo";
import { TiltInput } from "./input";
import { buildLevel, type BuiltLevel } from "./levelBuilder";
import { createMaterials } from "./materials";
import type { GamePhase, LevelDefinition } from "./types";
import { validateLevel } from "./validateLevel";

const BALL_RADIUS = 0.34;
const FIXED_DT = 1 / 60;

type Hud = {
  lives: HTMLElement;
  timer: HTMLElement;
  level: HTMLElement;
  banner: HTMLElement;
  overlay: HTMLElement;
  title: HTMLElement;
  copy: HTMLElement;
  primary: HTMLButtonElement;
  form: HTMLFormElement;
  name: HTMLInputElement;
  board: HTMLOListElement;
  status: HTMLElement;
  playStatus: HTMLElement;
};

type TestApi = {
  ready: boolean;
  start: () => Promise<void>;
  setTilt: (x: number, z: number) => void;
  setTimeLeft: (seconds: number) => void;
  setPaused: (paused: boolean) => void;
  state: () => Record<string, unknown>;
};

declare global {
  interface Window {
    __DILLO_TEST__?: TestApi;
  }
}

export function startGame(root: HTMLElement): () => void {
  const dev = new URLSearchParams(window.location.search).get("dev") === "1";
  const ui = mountUi(root, dev);
  let disposed = false;
  let cleanup = () => {};

  void boot().catch((error: unknown) => {
    ui.status.textContent = error instanceof Error ? error.message : "Could not start the game.";
    ui.overlay.hidden = false;
  });

  async function boot(): Promise<void> {
    await RAPIER.init();
    if (disposed) return;
    cleanup = run(ui, dev);
  }

  return () => {
    disposed = true;
    cleanup();
    if (window.__DILLO_TEST__) delete window.__DILLO_TEST__;
    root.replaceChildren();
  };
}

function run(ui: Hud & { canvasHost: HTMLElement }, dev: boolean): () => void {
  const level = getLevel(1);
  validateLevel(level);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  ui.canvasHost.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogDensity = level.environment?.fogDensity ?? 0;
  if (fogDensity > 0) scene.fog = new THREE.FogExp2(0xd9cfc2, fogDensity);

  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 20000);
  const materials = createMaterials();

  const sun = new THREE.Vector3();
  sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(68), THREE.MathUtils.degToRad(148));
  const skyTexture = createRoomTexture();
  scene.background = skyTexture;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(skyTexture);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.7;

  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x6a4a30, 0.55);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffe6c4, level.environment?.sunIntensity ?? 1.85);
  sunLight.position.copy(sun).multiplyScalar(28);
  sunLight.castShadow = true;
  const shadowSize = window.innerWidth < 700 ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 70;
  sunLight.shadow.camera.left = -18;
  sunLight.shadow.camera.right = 18;
  sunLight.shadow.camera.top = 18;
  sunLight.shadow.camera.bottom = -18;
  sunLight.shadow.bias = -0.00025;
  sunLight.target.position.set(0, -1, -6);
  scene.add(sunLight);
  scene.add(sunLight.target);

  addTable(scene, materials, level);

  const world = new RAPIER.World({ x: 0, y: -(level.tuning?.gravity ?? 18), z: 0 });
  world.timestep = FIXED_DT;
  const built = buildLevel(level, world, materials);
  scene.add(built.group);

  const ballBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(level.spawn[0], level.spawn[1], level.spawn[2])
      .setCcdEnabled(true)
      .setLinearDamping(0.12)
      .setAngularDamping(0.18)
      .setCanSleep(false),
  );
  const ballCollider = world.createCollider(
    RAPIER.ColliderDesc.ball(BALL_RADIUS).setFriction(0.86).setRestitution(0.05).setDensity(1.4),
    ballBody,
  );
  ballCollider.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

  const armadillo = createArmadillo(BALL_RADIUS, materials);
  scene.add(armadillo);

  const events = new RAPIER.EventQueue(true);
  const input = new TiltInput(dev, level.tuning?.tiltDegrees ?? 24, level.tuning?.tiltGain ?? 1);

  let phase: GamePhase = "title";
  let lives = level.lives;
  let timeLeft = level.timeLimitSec;
  let elapsed = 0;
  let invuln = 0;
  let wonScore = 0;
  let holeEntered = false;
  let blasting = false;
  let blastTimer = 0;
  let winTimer = 0;
  let last = performance.now();
  let accumulator = 0;
  let raf = 0;
  let paused = false;
  let gyroWatch = 0;
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();

  const setPhase = (next: GamePhase) => {
    phase = next;
    syncOverlay();
  };

  const syncHud = () => {
    ui.lives.textContent = "● ".repeat(lives).trim() || "—";
    const whole = Math.max(0, Math.ceil(timeLeft));
    const m = Math.floor(whole / 60);
    const s = String(whole % 60).padStart(2, "0");
    ui.timer.textContent = `${m}:${s}`;
    ui.level.textContent = level.name;
    ui.banner.hidden = phase === "title" || phase === "boot";
  };

  const syncOverlay = () => {
    ui.form.hidden = true;
    ui.board.hidden = true;
    ui.status.textContent = "";
    if (phase === "title") {
      ui.overlay.hidden = false;
      ui.title.textContent = "Dillo";
      ui.copy.textContent =
        "A rolled armadillo in a wooden maze tray. Tilt the phone to roll. There are no on-screen arrows.";
      ui.primary.hidden = false;
      ui.primary.textContent = "Start";
    } else if (phase === "won") {
      ui.overlay.hidden = false;
      ui.title.textContent = "Course clear";
      ui.copy.textContent = `Score ${wonScore}. ${lives} ${lives === 1 ? "life" : "lives"} left.`;
      ui.primary.hidden = false;
      ui.primary.textContent = "Play again";
      ui.form.hidden = false;
      ui.board.hidden = false;
      void refreshBoard();
    } else if (phase === "gameover") {
      ui.overlay.hidden = false;
      ui.title.textContent = "Game over";
      ui.copy.textContent = "The armadillo is out of lives.";
      ui.primary.hidden = false;
      ui.primary.textContent = "Try again";
    } else {
      ui.overlay.hidden = true;
    }
    syncHud();
  };

  const resetBall = () => {
    ballBody.setTranslation({ x: level.spawn[0], y: level.spawn[1], z: level.spawn[2] }, true);
    ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const boost of built.boosts) boost.armed = true;
    invuln = 0.7;
    holeEntered = false;
    blasting = false;
    blastTimer = 0;
    winTimer = 0;
  };

  const loseLife = (reason: string) => {
    if (phase !== "playing" || invuln > 0) return;
    lives -= 1;
    ui.playStatus.textContent = reason;
    if (lives <= 0) {
      lives = 0;
      setPhase("gameover");
      return;
    }
    phase = "respawning";
    syncHud();
    window.setTimeout(() => {
      if (phase !== "respawning") return;
      timeLeft = level.timeLimitSec;
      resetBall();
      phase = "playing";
      ui.playStatus.textContent = "";
      syncHud();
    }, 650);
  };

  const win = () => {
    if (phase !== "playing" || !blasting) return;
    const timeBonus = Math.round(timeLeft * 10);
    wonScore = timeBonus + lives * 500;
    elapsed = level.timeLimitSec - timeLeft;
    setPhase("won");
  };

  const beginPlay = async () => {
    const allowed = await input.requestPermission();
    if (!allowed) {
      ui.copy.textContent = "Motion access was declined. Dillo needs the phone gyroscope to roll.";
      return;
    }
    input.start();
    input.calibrate();
    lives = level.lives;
    timeLeft = level.timeLimitSec;
    resetBall();
    setPhase("playing");
    window.clearTimeout(gyroWatch);
    if (!dev) {
      gyroWatch = window.setTimeout(() => {
        if (phase === "playing" && !input.hasGyro()) {
          ui.banner.hidden = false;
          ui.playStatus.textContent = "Waiting for the gyroscope. Tilt the phone to roll.";
        }
      }, 1600);
    }
  };

  ui.primary.onclick = () => {
    if (phase === "title" || phase === "won" || phase === "gameover") void beginPlay();
  };

  ui.form.onsubmit = (event) => {
    event.preventDefault();
    void submitScore();
  };

  async function submitScore(): Promise<void> {
    ui.status.textContent = "Saving…";
    try {
      const response = await fetch("/api/scores", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: ui.name.value,
          score: wonScore,
          level: level.id,
          timeMs: Math.round(elapsed * 1000),
          lives,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        ui.status.textContent = payload.error ?? "Could not save the score.";
        return;
      }
      ui.status.textContent = "Score saved.";
      ui.form.hidden = true;
      await refreshBoard();
    } catch {
      ui.status.textContent = "Could not reach the score server.";
    }
  }

  async function refreshBoard(): Promise<void> {
    try {
      const response = await fetch(`/api/scores?level=${level.id}`);
      const payload = (await response.json()) as {
        scores?: { name: string; score: number }[];
      };
      ui.board.replaceChildren();
      for (const row of payload.scores ?? []) {
        const item = document.createElement("li");
        item.textContent = `${row.name} — ${row.score}`;
        ui.board.appendChild(item);
      }
      if ((payload.scores ?? []).length === 0) {
        const item = document.createElement("li");
        item.textContent = "No scores yet.";
        ui.board.appendChild(item);
      }
    } catch {
      ui.board.replaceChildren();
    }
  }

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener("resize", onResize);

  const stepPhysics = (tiltX: number, tiltZ: number) => {
    const gravity = activeGravity(built, ballBody, level);
    const mag = level.tuning?.gravity ?? 18;
    world.gravity.x = gravity.x + tiltX * mag * 0.72;
    world.gravity.y = gravity.y;
    world.gravity.z = gravity.z + tiltZ * mag * 0.72;

    world.step(events);
    events.drainCollisionEvents((handleA, handleB, started) => {
      if (!started || phase !== "playing") return;
      const other = handleA === ballCollider.handle ? handleB : handleB === ballCollider.handle ? handleA : null;
      if (other === null) return;
      const tag = built.sensors.get(other);
      if (!tag) return;
      if (tag.kind === "hazard") loseLife("Hit a hazard.");
      if (tag.kind === "boost") {
        const boost = built.boosts.find((item) => item.id === tag.id);
        if (boost?.armed) {
          boost.armed = false;
          ballBody.applyImpulse(
            {
              x: boost.direction.x * boost.strength,
              y: boost.direction.y * boost.strength,
              z: boost.direction.z * boost.strength,
            },
            true,
          );
        }
      }
    });

    if (!blasting) {
      const vel = ballBody.linvel();
      const speed = Math.hypot(vel.x, vel.y, vel.z);
      const maxSpeed = level.tuning?.maxSpeed ?? 9;
      if (speed > maxSpeed) {
        const scale = maxSpeed / speed;
        ballBody.setLinvel({ x: vel.x * scale, y: vel.y * scale, z: vel.z * scale }, true);
      }
    }

    const pos = ballBody.translation();
    const holeDx = pos.x - level.goal.position[0];
    const holeDz = pos.z - level.goal.position[2];
    const insideHole = Math.hypot(holeDx, holeDz) < level.goal.radius + 0.1;
    if (!holeEntered && insideHole && pos.y < level.goal.position[1] - 0.18) enterHole();
    const trayFloor = level.tray ? level.tray.floorY + 0.52 : level.killY;
    if (!holeEntered && !insideHole && pos.y < trayFloor) loseLife("Fell off the course.");
  };

  const enterHole = () => {
    if (holeEntered || phase !== "playing") return;
    holeEntered = true;
    blastTimer = 0.5;
    winTimer = 1.85;
    const pos = ballBody.translation();
    ballBody.setTranslation({ x: level.goal.position[0], y: pos.y, z: level.goal.position[2] }, true);
    const vel = ballBody.linvel();
    ballBody.setLinvel({ x: 0, y: Math.min(vel.y, -2.2), z: 0 }, true);
    ui.playStatus.textContent = "Into the hole.";
  };

  const launchFromHole = () => {
    blasting = true;
    const speed = level.goal.blast ?? 12;
    ballBody.setLinvel({ x: 0, y: speed, z: 0 }, true);
    ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    ui.playStatus.textContent = "Blasted up.";
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const rawDt = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(rawDt, 0.25);
    if (phase === "playing" && !paused) {
      if (!holeEntered) timeLeft -= Math.min(rawDt, 1);
      if (holeEntered) {
        blastTimer -= rawDt;
        winTimer -= rawDt;
        const depth = level.goal.depth ?? 1.15;
        const droppedIn = ballBody.translation().y < level.goal.position[1] - Math.min(0.62, depth - 0.35);
        if (!blasting && (droppedIn || blastTimer <= 0)) launchFromHole();
        if (blasting && winTimer <= 0) win();
      }
      invuln = Math.max(0, invuln - dt);
      if (timeLeft <= 0) {
        timeLeft = 0;
        loseLife("Time ran out.");
      }
      const tilt = holeEntered ? { x: 0, z: 0 } : input.sample();
      accumulator += dt;
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 15) {
        stepPhysics(tilt.x, tilt.z);
        accumulator -= FIXED_DT;
        steps++;
      }
      syncHud();
    }

    const pos = ballBody.translation();
    const rot = ballBody.rotation();
    armadillo.position.set(pos.x, pos.y, pos.z);
    armadillo.quaternion.set(rot.x, rot.y, rot.z, rot.w);

    const distance = level.camera?.distance ?? 5.1;
    const height = level.camera?.height ?? 2.35;
    camPos.set(pos.x * 0.35, pos.y + height, pos.z + distance);
    camera.position.lerp(camPos, 1 - Math.pow(0.0008, dt));
    look.set(pos.x, pos.y + 0.15, pos.z - 1.6);
    camera.lookAt(look);
    sunLight.target.position.set(pos.x, pos.y, pos.z);

    renderer.render(scene, camera);
  };

  camera.position.set(2.4, 8.2, 12.8);
  camera.lookAt(0, -0.8, -3.4);
  setPhase("title");
  raf = requestAnimationFrame(frame);

  if (dev) {
    window.__DILLO_TEST__ = {
      ready: true,
      start: () => beginPlay(),
      setTilt: (x, z) => input.setDevTilt(x, z),
      setTimeLeft: (seconds: number) => {
        timeLeft = seconds;
      },
      setPaused: (next: boolean) => {
        paused = next;
      },
      state: () => {
        const pos = ballBody.translation();
        return {
          phase,
          lives,
          timeLeft,
          score: wonScore,
          position: { x: pos.x, y: pos.y, z: pos.z },
          gyro: input.hasGyro(),
          holeEntered,
          blasting,
        };
      },
    };
  }

  return () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(gyroWatch);
    window.removeEventListener("resize", onResize);
    input.stop();
    events.free();
    world.free();
    skyTexture.dispose();
    envTarget.dispose();
    pmrem.dispose();
    renderer.dispose();
  };
}

function createRoomTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, "#efe4d4");
  gradient.addColorStop(0.45, "#e2d3c0");
  gradient.addColorStop(0.7, "#cbb79f");
  gradient.addColorStop(1, "#8d6844");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 512);
  const windowLight = ctx.createRadialGradient(280, 120, 10, 280, 120, 180);
  windowLight.addColorStop(0, "rgba(255, 248, 230, 0.9)");
  windowLight.addColorStop(1, "rgba(255, 248, 230, 0)");
  ctx.fillStyle = windowLight;
  ctx.fillRect(80, 0, 420, 280);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function addTable(
  scene: THREE.Scene,
  materials: ReturnType<typeof createMaterials>,
  level: LevelDefinition,
): void {
  const tray = level.tray;
  const top = tray ? tray.floorY - tray.thickness : -2.6;
  const table = new THREE.Mesh(new THREE.BoxGeometry(16, 0.28, 28), materials.table);
  table.position.set(0, top - 0.14, -7);
  table.receiveShadow = true;
  table.castShadow = true;
  scene.add(table);
}

function activeGravity(built: BuiltLevel, body: RAPIER.RigidBody, level: LevelDefinition): THREE.Vector3 {
  const pos = body.translation();
  for (const zone of built.gravityZones) {
    if (
      pos.x >= zone.min.x &&
      pos.x <= zone.max.x &&
      pos.y >= zone.min.y &&
      pos.y <= zone.max.y &&
      pos.z >= zone.min.z &&
      pos.z <= zone.max.z
    ) {
      return zone.gravity;
    }
  }
  void level;
  return built.baseGravity;
}

function mountUi(root: HTMLElement, dev: boolean): Hud & { canvasHost: HTMLElement } {
  root.innerHTML = `
    <div class="canvas-host"></div>
    <div class="banner" hidden>
      <div><span class="kicker">Level</span><strong data-level></strong></div>
      <div><span class="kicker">Lives</span><strong data-lives></strong></div>
      <div><span class="kicker">Time</span><strong data-timer></strong></div>
    </div>
    <p class="status-line" data-play-status></p>
    <div class="overlay">
      <div class="card">
        <p class="eyebrow">Tilt marble</p>
        <h1 data-title>Dillo</h1>
        <p data-copy></p>
        <button type="button" data-primary>Start</button>
        <form data-form hidden>
          <label>Name <input data-name maxlength="16" autocomplete="nickname" /></label>
          <button type="submit">Save score</button>
        </form>
        <ol data-board hidden></ol>
        <p class="status" data-status></p>
      </div>
    </div>
  `;
  if (dev) root.dataset.dev = "1";
  const canvasHost = root.querySelector(".canvas-host") as HTMLElement;
  return {
    canvasHost,
    lives: root.querySelector("[data-lives]") as HTMLElement,
    timer: root.querySelector("[data-timer]") as HTMLElement,
    level: root.querySelector("[data-level]") as HTMLElement,
    banner: root.querySelector(".banner") as HTMLElement,
    overlay: root.querySelector(".overlay") as HTMLElement,
    title: root.querySelector("[data-title]") as HTMLElement,
    copy: root.querySelector("[data-copy]") as HTMLElement,
    primary: root.querySelector("[data-primary]") as HTMLButtonElement,
    form: root.querySelector("[data-form]") as HTMLFormElement,
    name: root.querySelector("[data-name]") as HTMLInputElement,
    board: root.querySelector("[data-board]") as HTMLOListElement,
    status: root.querySelector("[data-status]") as HTMLElement,
    playStatus: root.querySelector("[data-play-status]") as HTMLElement,
  };
}
