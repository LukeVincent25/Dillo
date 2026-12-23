import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { FIRST_LEVEL, getLevel, hasLevel } from "@/levels";
import { createArmadillo } from "./armadillo";
import { TiltInput } from "./input";
import { buildLevel, type BuiltLevel } from "./levelBuilder";
import { createMaterials } from "./materials";
import {
  continueLevelId,
  hasProgress,
  recordLevelClear,
  recordLevelStart,
} from "./progress";
import {
  bindStartMenu,
  continuePlayLevelId,
  playLevelId,
  renderStartMenu,
  type StartMenuUi,
} from "./startMenu";
import type { GamePhase, LevelDefinition } from "./types";
import { validateLevel } from "./validateLevel";

const BALL_RADIUS = 0.34;
const FIXED_DT = 1 / 60;

type Hud = StartMenuUi & {
  lives: HTMLElement;
  timer: HTMLElement;
  level: HTMLElement;
  banner: HTMLElement;
  primary: HTMLButtonElement;
  form: HTMLFormElement;
  name: HTMLInputElement;
  board: HTMLOListElement;
  status: HTMLElement;
  playStatus: HTMLElement;
  canvasHost: HTMLElement;
};

type TestApi = {
  ready: boolean;
  start: () => Promise<void>;
  setTilt: (x: number, z: number) => void;
  setTimeLeft: (seconds: number) => void;
  setPaused: (paused: boolean) => void;
  state: () => Record<string, unknown>;
};

type RunOptions = {
  autoStart?: boolean;
  onRequestLevel: (levelId: number, startNow: boolean) => void;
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
    const startId = hasProgress() && hasLevel(continueLevelId()) ? continueLevelId() : FIRST_LEVEL;
    launch(startId, false);
  }

  function launch(levelId: number, autoStart: boolean): void {
    if (disposed) return;
    cleanup();
    const safeId = hasLevel(levelId) ? levelId : FIRST_LEVEL;
    cleanup = run(ui, dev, safeId, {
      autoStart,
      onRequestLevel: (nextId, startNow) => launch(nextId, startNow),
    });
  }

  return () => {
    disposed = true;
    cleanup();
    if (window.__DILLO_TEST__) delete window.__DILLO_TEST__;
    root.replaceChildren();
  };
}

function run(ui: Hud, dev: boolean, levelId: number, options: RunOptions): () => void {
  const level = getLevel(levelId);
  validateLevel(level);
  ui.canvasHost.replaceChildren();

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
  world.timestep = FIXED_DT;
  const built = buildLevel(level, world, materials);
  scene.add(built.group);
  addSupports(scene, materials);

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
    ui.banner.hidden = phase === "title" || phase === "levelselect" || phase === "boot";
  };

  const hideStartMenu = () => {
    ui.home.hidden = true;
    ui.levelsPanel.hidden = true;
    ui.play.hidden = true;
    ui.continueBtn.hidden = true;
    ui.levelsBtn.hidden = true;
    ui.levelsBack.hidden = true;
  };

  const syncOverlay = () => {
    ui.form.hidden = true;
    ui.board.hidden = true;
    ui.status.textContent = "";
    if (phase === "title" || phase === "levelselect") {
      ui.primary.hidden = true;
      renderStartMenu(ui, phase === "levelselect" ? "levels" : "home");
      ui.levelsBack.hidden = phase !== "levelselect";
    } else if (phase === "won") {
      hideStartMenu();
      ui.menuBtn.hidden = false;
      ui.overlay.hidden = false;
      ui.title.textContent = "Course clear";
      ui.copy.textContent = `Score ${wonScore}. ${lives} ${lives === 1 ? "life" : "lives"} left.`;
      ui.primary.hidden = false;
      ui.primary.textContent = "Play again";
      ui.form.hidden = false;
      ui.board.hidden = false;
      void refreshBoard();
    } else if (phase === "gameover") {
      hideStartMenu();
      ui.menuBtn.hidden = false;
      ui.overlay.hidden = false;
      ui.title.textContent = "Game over";
      ui.copy.textContent = "The armadillo is out of lives.";
      ui.primary.hidden = false;
      ui.primary.textContent = "Try again";
    } else {
      hideStartMenu();
      ui.menuBtn.hidden = true;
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
    recordLevelClear(level.id);
    setPhase("won");
  };

  const requestLevel = async (nextLevelId: number) => {
    if (nextLevelId === level.id) {
      void beginPlay();
      return;
    }
    const allowed = await input.requestPermission();
    if (!allowed) {
      ui.overlay.hidden = false;
      ui.copy.textContent = "Motion access was declined. Dillo needs the phone gyroscope to roll.";
      return;
    }
    options.onRequestLevel(nextLevelId, true);
  };

  const beginPlay = async (skipPermission = false) => {
    if (!skipPermission) {
      const allowed = await input.requestPermission();
      if (!allowed) {
        ui.overlay.hidden = false;
        ui.copy.textContent = "Motion access was declined. Dillo needs the phone gyroscope to roll.";
        return;
      }
    }
    input.start();
    input.calibrate();
    recordLevelStart(level.id);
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

  bindStartMenu(ui, {
    play: () => {
      void requestLevel(playLevelId());
    },
    continueRun: () => {
      void requestLevel(continuePlayLevelId());
    },
    openLevels: () => setPhase("levelselect"),
    closeLevels: () => setPhase("title"),
    pickLevel: (nextLevelId) => {
      void requestLevel(nextLevelId);
    },
  });

  ui.primary.onclick = () => {
    if (phase === "won" || phase === "gameover") void beginPlay();
  };

  ui.menuBtn.onclick = () => {
    if (phase === "won" || phase === "gameover") setPhase("title");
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
        }
      }
    });

    const vel = ballBody.linvel();
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    const maxSpeed = level.tuning?.maxSpeed ?? 9;
    if (speed > maxSpeed) {
      const scale = maxSpeed / speed;
      ballBody.setLinvel({ x: vel.x * scale, y: vel.y * scale, z: vel.z * scale }, true);
    }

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
  if (options.autoStart) void beginPlay(true);
  else setPhase("title");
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
    input.stop();
    events.free();
    world.free();
    skyTexture.dispose();
    envTarget.dispose();
    pmrem.dispose();
    renderer.dispose();
  };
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

function mountUi(root: HTMLElement, dev: boolean): Hud {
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
        <div class="menu-actions" data-home>
          <button type="button" data-play>Play</button>
          <button type="button" class="secondary" data-continue hidden>Continue</button>
          <button type="button" class="secondary" data-levels>Levels</button>
        </div>
        <div class="levels-panel" data-levels-panel hidden>
          <div class="level-list" data-level-list></div>
          <button type="button" class="secondary" data-levels-back>Back</button>
        </div>
        <button type="button" data-primary hidden>Start</button>
        <button type="button" class="secondary" data-menu hidden>Menu</button>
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
    home: root.querySelector("[data-home]") as HTMLElement,
    play: root.querySelector("[data-play]") as HTMLButtonElement,
    continueBtn: root.querySelector("[data-continue]") as HTMLButtonElement,
    levelsBtn: root.querySelector("[data-levels]") as HTMLButtonElement,
    levelsPanel: root.querySelector("[data-levels-panel]") as HTMLElement,
    levelList: root.querySelector("[data-level-list]") as HTMLElement,
    levelsBack: root.querySelector("[data-levels-back]") as HTMLButtonElement,
    menuBtn: root.querySelector("[data-menu]") as HTMLButtonElement,
    primary: root.querySelector("[data-primary]") as HTMLButtonElement,
    form: root.querySelector("[data-form]") as HTMLFormElement,
    name: root.querySelector("[data-name]") as HTMLInputElement,
    board: root.querySelector("[data-board]") as HTMLOListElement,
    status: root.querySelector("[data-status]") as HTMLElement,
    playStatus: root.querySelector("[data-play-status]") as HTMLElement,
  };
}
