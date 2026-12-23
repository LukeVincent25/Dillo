import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { getLevel } from "@/levels";
import { createArmadillo } from "./armadillo";
import { GameAudio } from "./audio";
import { TiltInput } from "./input";
import { buildLevel, type BuiltLevel } from "./levelBuilder";
import { createMaterials } from "./materials";
import {
  BALL_RADIUS,
  FIXED_DT,
  applyTiltGravity,
  capPlanarSpeed,
  configureWorld,
  createArmadilloBody,
} from "./physics";
import type { GamePhase, LevelDefinition } from "./types";
import { validateLevel } from "./validateLevel";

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
  scene.fog = new THREE.FogExp2(0xc5d5de, level.environment?.fogDensity ?? 0.008);

  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 20000);
  const materials = createMaterials();

  const sun = new THREE.Vector3();
  sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(68), THREE.MathUtils.degToRad(148));
  const skyTexture = createSkyTexture();
  scene.background = skyTexture;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(skyTexture);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.85;

  const hemi = new THREE.HemisphereLight(0xb9d0e0, 0x5a4630, 0.42);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffe2b8, level.environment?.sunIntensity ?? 2.35);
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

  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 48), materials.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -12;
  ground.receiveShadow = true;
  scene.add(ground);

  const world = new RAPIER.World({ x: 0, y: -(level.tuning?.gravity ?? 18), z: 0 });
  configureWorld(world);
  const built = buildLevel(level, world, materials);
  scene.add(built.group);
  addSupports(scene, materials);

  const { body: ballBody, collider: ballCollider } = createArmadilloBody(world, {
    x: level.spawn[0],
    y: level.spawn[1],
    z: level.spawn[2],
  });

  const armadillo = createArmadillo(BALL_RADIUS, materials);
  scene.add(armadillo);

  const events = new RAPIER.EventQueue(true);
  const input = new TiltInput(dev, level.tuning?.tiltDegrees ?? 24, level.tuning?.tiltGain ?? 1);
  const audio = new GameAudio();

  const hearGesture = () => {
    audio.unlockFromGesture();
  };
  window.addEventListener("pointerdown", hearGesture);
  window.addEventListener("keydown", hearGesture);
  window.addEventListener("touchstart", hearGesture, { passive: true });

  let phase: GamePhase = "title";
  let lives = level.lives;
  let timeLeft = level.timeLimitSec;
  let elapsed = 0;
  let invuln = 0;
  let wonScore = 0;
  let savingScore = false;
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
        "A rolled armadillo, a wooden course, and your phone. Tilt to roll. There are no on-screen arrows.";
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
  };

  const loseLife = (reason: string) => {
    if (phase !== "playing" || invuln > 0) return;
    lives -= 1;
    ui.playStatus.textContent = reason;
    if (reason === "Fell off the course.") audio.playFall();
    else audio.playImpact(0.85);
    audio.setRolling(0, false);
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
    if (phase !== "playing") return;
    const timeBonus = Math.round(timeLeft * 10);
    wonScore = timeBonus + lives * 500;
    elapsed = level.timeLimitSec - timeLeft;
    audio.playWin();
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
    audio.unlockFromGesture();
    audio.playMenu();
    if (phase === "title" || phase === "won" || phase === "gameover") void beginPlay();
  };

  ui.form.onsubmit = (event) => {
    event.preventDefault();
    audio.unlockFromGesture();
    audio.playMenu();
    void submitScore();
  };

  async function submitScore(): Promise<void> {
    if (savingScore) return;
    savingScore = true;
    const submit = ui.form.querySelector("button[type='submit']") as HTMLButtonElement | null;
    if (submit) submit.disabled = true;
    ui.status.textContent = "Saving…";
    try {
      const response = await fetch("/api/scores", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          name: ui.name.value,
          score: wonScore,
          level: level.id,
          timeMs: Math.round(elapsed * 1000),
          lives,
        }),
      });
      const payload = await readJson(response);
      if (!response.ok) {
        ui.status.textContent = payload.error ?? "Could not save the score.";
        return;
      }
      ui.status.textContent = "Score saved.";
      ui.form.hidden = true;
      await refreshBoard();
    } catch {
      ui.status.textContent = "Could not reach the score server.";
    } finally {
      savingScore = false;
      if (submit) submit.disabled = false;
    }
  }

  async function refreshBoard(): Promise<void> {
    try {
      const response = await fetch(`/api/scores?level=${level.id}`, { cache: "no-store" });
      const payload = await readJson(response);
      ui.board.replaceChildren();
      if (!response.ok) {
        const item = document.createElement("li");
        item.textContent = payload.error ?? "Could not load scores.";
        ui.board.appendChild(item);
        return;
      }
      const scores = Array.isArray(payload.scores) ? payload.scores : [];
      for (const row of scores) {
        const item = document.createElement("li");
        item.textContent = `${row.name} — ${row.score}`;
        ui.board.appendChild(item);
      }
      if (scores.length === 0) {
        const item = document.createElement("li");
        item.textContent = "No scores yet.";
        ui.board.appendChild(item);
      }
    } catch {
      ui.board.replaceChildren();
      const item = document.createElement("li");
      item.textContent = "Could not load scores.";
      ui.board.appendChild(item);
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
    applyTiltGravity(world, gravity, tiltX, tiltZ, mag);

    world.step(events);
    events.drainCollisionEvents((handleA, handleB, started) => {
      if (!started || phase !== "playing") return;
      const other = handleA === ballCollider.handle ? handleB : handleB === ballCollider.handle ? handleA : null;
      if (other === null) return;
      const tag = built.sensors.get(other);
      if (!tag) {
        const vel = ballBody.linvel();
        const speed = Math.hypot(vel.x, vel.y, vel.z);
        if (speed > 0.7 || Math.abs(vel.y) > 1.15) audio.playImpact(Math.min(1, speed / 4.5));
        return;
      }
      if (tag.kind === "goal") win();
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
          audio.playBoost();
        }
      }
    });

    capPlanarSpeed(ballBody, gravity, level.tuning?.maxSpeed ?? 9);

    const pos = ballBody.translation();
    if (pos.y < level.killY) loseLife("Fell off the course.");
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const rawDt = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(rawDt, 0.25);
    if (phase === "playing" && !paused) {
      timeLeft -= Math.min(rawDt, 1);
      invuln = Math.max(0, invuln - dt);
      if (timeLeft <= 0) {
        timeLeft = 0;
        loseLife("Time ran out.");
      }
      const tilt = input.sample();
      accumulator += dt;
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 15) {
        stepPhysics(tilt.x, tilt.z);
        accumulator -= FIXED_DT;
        steps++;
      }
      syncHud();
      const rollingVel = ballBody.linvel();
      const rollingSpeed = Math.hypot(rollingVel.x, rollingVel.y, rollingVel.z);
      let grounded = false;
      world.contactPairsWith(ballCollider, (other) => {
        if (!other.isSensor()) grounded = true;
      });
      audio.setRolling(rollingSpeed, grounded);
    } else {
      audio.setRolling(0, false);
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

  camera.position.set(0, 4.2, 8.5);
  camera.lookAt(0, 0.4, 0);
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
        };
      },
    };
  }

  return () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(gyroWatch);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pointerdown", hearGesture);
    window.removeEventListener("keydown", hearGesture);
    window.removeEventListener("touchstart", hearGesture);
    audio.dispose();
    input.stop();
    events.free();
    world.free();
    skyTexture.dispose();
    envTarget.dispose();
    pmrem.dispose();
    renderer.dispose();
  };
}

async function readJson(response: Response): Promise<{
  error?: string;
  scores?: { name: string; score: number }[];
}> {
  try {
    return (await response.json()) as {
      error?: string;
      scores?: { name: string; score: number }[];
    };
  } catch {
    return {};
  }
}

function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, "#3d7eae");
  gradient.addColorStop(0.42, "#7eb0d0");
  gradient.addColorStop(0.62, "#d5e3ea");
  gradient.addColorStop(1, "#8aa7b4");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 512);
  const sun = ctx.createRadialGradient(760, 150, 8, 760, 150, 90);
  sun.addColorStop(0, "rgba(255, 244, 214, 0.95)");
  sun.addColorStop(0.25, "rgba(255, 214, 150, 0.35)");
  sun.addColorStop(1, "rgba(255, 214, 150, 0)");
  ctx.fillStyle = sun;
  ctx.fillRect(640, 40, 240, 220);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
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

function addSupports(scene: THREE.Scene, materials: ReturnType<typeof createMaterials>): void {
  const spots: [number, number, number][] = [
    [-1.2, -6, 1.4],
    [1.2, -6, 1.4],
    [-1.2, -6.4, -6.2],
    [1.2, -6.4, -6.2],
    [-1.3, -6.4, -16.3],
    [1.3, -6.4, -16.3],
  ];
  for (const [x, y, z] of spots) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 12, 10),
      new THREE.MeshPhysicalMaterial({ color: 0x4a2e1c, roughness: 0.78, metalness: 0.02 }),
    );
    post.position.set(x, y, z);
    post.castShadow = true;
    scene.add(post);
  }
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
