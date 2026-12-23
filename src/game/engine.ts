import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { FIRST_LEVEL, getLevel, hasLevel } from "@/levels";
import { createArmadillo } from "./armadillo";
import { GameAudio } from "./audio";
import { mountHatRack } from "./hatUi";
import { applyHat, getHat, isHatId, type HatId } from "./hats";
import {
  hideResultOverlay,
  mountGameHud,
  renderFail,
  renderGameOver,
  renderPlayHud,
  renderWin,
  type GameHud,
} from "./hud";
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
import {
  continueLevelId,
  equipHat,
  hasProgress,
  isLevelUnlocked,
  loadProgress,
  newlyUnlockedHats,
  reachLevel,
  recordLevelClear,
  recordLevelStart,
  saveProgress,
  type PlayerProgress,
} from "./progress";
import {
  bindStartMenu,
  continuePlayLevelId,
  playLevelId,
  renderStartMenu,
} from "./startMenu";
import type { GamePhase, LevelDefinition } from "./types";
import { validateLevel } from "./validateLevel";
import { bindViewport, lockPlayfieldGestures, readViewportSize } from "./viewport";

const FAIL_HOLD_MS = 1600;

type TestApi = {
  ready: boolean;
  start: () => Promise<void>;
  setTilt: (x: number, z: number) => void;
  setTimeLeft: (seconds: number) => void;
  setPaused: (paused: boolean) => void;
  loseLife: (reason?: string) => void;
  winNow: () => void;
  reachLevel: (level: number) => void;
  equipHat: (hatId: string | null) => void;
  loadLevel: (levelId: number) => void;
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
  const ui = mountGameHud(root, dev);
  const hatRack = mountHatRack(ui.card);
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
    cleanup = run(ui, hatRack, dev, safeId, {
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

function run(
  ui: GameHud,
  hatRack: ReturnType<typeof mountHatRack>,
  dev: boolean,
  levelId: number,
  options: RunOptions,
): () => void {
  const level = getLevel(levelId);
  validateLevel(level);
  ui.canvasHost.replaceChildren();

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const bootView = readViewportSize();
  renderer.setSize(bootView.width, bootView.height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  ui.canvasHost.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogDensity = level.environment?.fogDensity ?? 0;
  if (fogDensity > 0) scene.fog = new THREE.FogExp2(0xd9cfc2, fogDensity);

  const camera = new THREE.PerspectiveCamera(55, bootView.width / bootView.height, 0.1, 20000);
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
  const shadowSize = bootView.width < 700 ? 1024 : 2048;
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

  if (level.tray) addTable(scene, materials, level);

  const world = new RAPIER.World({ x: 0, y: -(level.tuning?.gravity ?? 18), z: 0 });
  configureWorld(world);
  const built = buildLevel(level, world, materials);
  scene.add(built.group);

  const { body: ballBody, collider: ballCollider } = createArmadilloBody(world, {
    x: level.spawn[0],
    y: level.spawn[1],
    z: level.spawn[2],
  });

  const armadillo = createArmadillo(BALL_RADIUS, materials);
  scene.add(armadillo);

  let progress = loadProgress();
  applyHat(armadillo, progress.equippedHat, BALL_RADIUS);

  const persistProgress = (next: PlayerProgress) => {
    progress = saveProgress(next);
    applyHat(armadillo, progress.equippedHat, BALL_RADIUS);
    hatRack.refresh(progress, onEquipHat);
  };

  const onEquipHat = (hatId: HatId | null) => {
    persistProgress(equipHat(progress, hatId));
  };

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
  let failReason = "";
  let failTimer = 0;
  let unlockedThisWin: HatId[] = [];
  let savingScore = false;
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

  const nextLevelReady = () => {
    const nextId = level.id + 1;
    return hasLevel(nextId) && isLevelUnlocked(nextId, progress);
  };

  const setPhase = (next: GamePhase) => {
    phase = next;
    syncOverlay();
  };

  const syncHud = () => {
    renderPlayHud(ui, {
      phase,
      levelId: level.id,
      lives,
      maxLives: level.lives,
      timeLeft,
    });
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
    renderFail(ui, phase === "respawning" ? { reason: failReason, lives, levelId: level.id } : null);
    if (phase === "title" || phase === "levelselect") {
      ui.primary.hidden = true;
      ui.menuBtn.hidden = true;
      renderStartMenu(ui, phase === "levelselect" ? "levels" : "home", progress);
      ui.levelsBack.hidden = phase !== "levelselect";
      ui.eyebrow.textContent = "Tilt marble";
    } else if (phase === "won") {
      hideStartMenu();
      ui.menuBtn.hidden = false;
      const unlockNote =
        unlockedThisWin.length === 0
          ? ""
          : ` Unlocked ${unlockedThisWin.map((id) => getHat(id).name).join(", ")}.`;
      renderWin(ui, {
        levelId: level.id,
        score: wonScore,
        lives,
        timeLeft,
        unlockNote,
        nextLevel: nextLevelReady(),
      });
      void refreshBoard();
    } else if (phase === "gameover") {
      hideStartMenu();
      ui.menuBtn.hidden = false;
      renderGameOver(ui, { levelId: level.id });
    } else {
      hideStartMenu();
      ui.menuBtn.hidden = true;
      hideResultOverlay(ui);
    }
    const showHats = phase === "title" || phase === "won" || phase === "gameover";
    hatRack.root.hidden = !showHats;
    if (showHats) hatRack.refresh(progress, onEquipHat);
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
    failReason = reason;
    ui.playStatus.textContent = "";
    if (reason === "Fell off the course.") audio.playFall();
    else audio.playImpact(0.85);
    audio.setRolling(0, false);
    if (lives <= 0) {
      lives = 0;
      setPhase("gameover");
      return;
    }
    phase = "respawning";
    syncOverlay();
    window.clearTimeout(failTimer);
    failTimer = window.setTimeout(() => {
      if (phase !== "respawning") return;
      timeLeft = level.timeLimitSec;
      resetBall();
      phase = "playing";
      failReason = "";
      ui.playStatus.textContent = "";
      syncOverlay();
    }, FAIL_HOLD_MS);
  };

  const win = () => {
    if (phase !== "playing") return;
    const timeBonus = Math.round(timeLeft * 10);
    wonScore = timeBonus + lives * 500;
    elapsed = level.timeLimitSec - timeLeft;
    const before = progress;
    persistProgress(recordLevelClear(level.id));
    unlockedThisWin = newlyUnlockedHats(before, progress);
    audio.playWin();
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
      ui.copy.textContent = motionDeniedCopy();
      return;
    }
    options.onRequestLevel(nextLevelId, true);
  };

  const beginPlay = async (skipPermission = false) => {
    if (!skipPermission) {
      const allowed = await input.requestPermission();
      if (!allowed) {
        ui.overlay.hidden = false;
        ui.copy.textContent = motionDeniedCopy();
        return;
      }
    }
    audio.unlockFromGesture();
    input.start();
    input.calibrate();
    persistProgress(recordLevelStart(level.id));
    lives = level.lives;
    timeLeft = level.timeLimitSec;
    resetBall();
    failReason = "";
    ui.playStatus.textContent = "";
    setPhase("playing");
    window.clearTimeout(gyroWatch);
    window.clearTimeout(failTimer);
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
      audio.unlockFromGesture();
      audio.playMenu();
      void requestLevel(playLevelId());
    },
    continueRun: () => {
      audio.unlockFromGesture();
      audio.playMenu();
      void requestLevel(continuePlayLevelId());
    },
    openLevels: () => {
      audio.unlockFromGesture();
      audio.playMenu();
      setPhase("levelselect");
    },
    closeLevels: () => {
      audio.playMenu();
      setPhase("title");
    },
    pickLevel: (nextLevelId) => {
      audio.unlockFromGesture();
      audio.playMenu();
      void requestLevel(nextLevelId);
    },
  });

  ui.primary.onclick = () => {
    audio.unlockFromGesture();
    audio.playMenu();
    if (phase === "won" && nextLevelReady()) {
      options.onRequestLevel(level.id + 1, true);
      return;
    }
    if (phase === "won" || phase === "gameover") void beginPlay();
  };

  ui.menuBtn.onclick = () => {
    audio.playMenu();
    if (phase === "won" || phase === "gameover") setPhase("title");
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
    const view = readViewportSize();
    camera.aspect = view.width / view.height;
    camera.updateProjectionMatrix();
    renderer.setSize(view.width, view.height);
  };
  const unbindViewport = bindViewport(onResize);
  const unlockGestures = lockPlayfieldGestures(ui.canvasHost);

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

    if (!blasting) capPlanarSpeed(ballBody, gravity, level.tuning?.maxSpeed ?? 9);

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
      if (!holeEntered && input.hasGyro() && ui.playStatus.textContent.startsWith("Waiting for the gyroscope")) {
        ui.playStatus.textContent = "";
      }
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

  camera.position.set(2.4, 8.2, 12.8);
  camera.lookAt(0, -0.8, -3.4);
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
        syncHud();
      },
      loseLife: (reason = "Fell off the course.") => {
        loseLife(reason);
      },
      winNow: () => {
        win();
      },
      setPaused: (next: boolean) => {
        paused = next;
      },
      reachLevel: (nextLevel: number) => {
        persistProgress(reachLevel(progress, nextLevel));
        syncOverlay();
      },
      equipHat: (hatId: string | null) => {
        onEquipHat(hatId && isHatId(hatId) ? hatId : null);
        syncOverlay();
      },
      loadLevel: (nextId: number) => {
        options.onRequestLevel(nextId, false);
      },
      state: () => {
        const pos = ballBody.translation();
        return {
          phase,
          lives,
          timeLeft,
          level: level.id,
          score: wonScore,
          failReason,
          position: { x: pos.x, y: pos.y, z: pos.z },
          gyro: input.hasGyro(),
          highestLevelReached: progress.highestLevelReached,
          unlockedHats: progress.unlockedHats,
          equippedHat: progress.equippedHat,
          holeEntered,
          blasting,
        };
      },
    };
  }

  return () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(gyroWatch);
    window.clearTimeout(failTimer);
    unbindViewport();
    unlockGestures();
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

function motionDeniedCopy(): string {
  return window.isSecureContext
    ? "Motion access was declined. Allow motion and orientation for this page, then tap Play again."
    : "Open Dillo over HTTPS on the phone, then tap Play and allow motion.";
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

