import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { FIRST_LEVEL, getLevel, hasLevel } from "@/levels";
import { QUARTER_TURN_COURSE } from "./quarterTurnCourse";
import { createArmadillo } from "./armadillo";
import { GameAudio } from "./audio";
import { mountHatRack } from "./hatUi";
import { applyHat, isHatId, type HatId } from "./hats";
import {
  hideResultOverlay,
  mountGameHud,
  renderFail,
  renderGameOver,
  renderPlayHud,
  renderStartCard,
  renderWin,
  type GameHud,
} from "./hud";
import {
  applyBoardVisualTilt,
  boardTiltTarget,
  buildCoursePath,
  courseHeadingAt,
  placeChaseCamera,
  smoothBoardTilt,
  tiltToWorld,
  updateChaseHeading,
} from "./chase";
import { motionPermissionRequired, TiltInput } from "./input";
import { buildLevel, type BuiltLevel } from "./levelBuilder";
import { createMaterials } from "./materials";
import { createRoomTexture } from "./textures";
import {
  BALL_RADIUS,
  FIXED_DT,
  applyTiltGravity,
  capPlanarSpeed,
  configureWorld,
  containmentTop,
  createArmadilloBody,
  skyLaunchSpeed,
} from "./physics";
import {
  equipHat,
  isLevelUnlocked,
  loadProgress,
  newlyUnlockedHats,
  reachLevel,
  recordLevelClear,
  recordLevelStart,
  saveProgress,
  type PlayerProgress,
} from "./progress";
import { bindStartMenu } from "./startMenu";
import { buildStoreEnvironment } from "./storeEnvironment";
import type { GamePhase, LevelDefinition } from "./types";
import { validateLevel } from "./validateLevel";
import { bindViewport, lockPlayfieldGestures, readViewportSize } from "./viewport";
import {
  listClientScores,
  listTopClientScores,
  persistLastPlayerName,
  readLastPlayerName,
  saveClientScore,
} from "@/lib/clientScores";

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
  loadQuarterTurn: () => void;
  state: () => Record<string, unknown>;
};

type RunOptions = {
  autoStart?: boolean;
  dropIn?: boolean;
  onRequestLevel: (levelId: number, startNow: boolean, dropIn?: boolean, keepScore?: boolean) => void;
  onRequestQuarterTurn: () => void;
};

declare global {
  interface Window {
    __DILLO_TEST__?: TestApi;
  }
}

export function startGame(root: HTMLElement): () => void {
  const dev = new URLSearchParams(window.location.search).get("dev") === "1";
  const ui = mountGameHud(root, dev);
  const hatRack = mountHatRack(root);
  const session = { score: 0, motionSettled: false };
  ui.overlay.hidden = true;
  let disposed = false;
  let cleanup = () => {};

  void boot().catch((error: unknown) => {
    ui.overlay.hidden = false;
    renderStartCard(ui);
  });

  async function boot(): Promise<void> {
    await RAPIER.init();
    if (disposed) return;
    launch(FIRST_LEVEL, false);
  }

  function launch(
    levelId: number,
    autoStart: boolean,
    dropIn = false,
    keepScore = false,
    levelOverride?: LevelDefinition,
  ): void {
    if (disposed) return;
    cleanup();
    if (!keepScore) session.score = 0;
    const safeId = levelOverride ? levelOverride.id : hasLevel(levelId) ? levelId : FIRST_LEVEL;
    cleanup = run(ui, hatRack, dev, safeId, session, {
      autoStart,
      dropIn,
      onRequestLevel: (nextId, startNow, nextDropIn = false, nextKeepScore = false) =>
        launch(nextId, startNow, nextDropIn, nextKeepScore),
      onRequestQuarterTurn: () => launch(QUARTER_TURN_COURSE.id, true, true, false, QUARTER_TURN_COURSE),
    }, levelOverride);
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
  session: { score: number; motionSettled: boolean },
  options: RunOptions,
  levelOverride?: LevelDefinition,
): () => void {
  const level = levelOverride ?? getLevel(levelId);
  if (!levelOverride) validateLevel(level);
  ui.canvasHost.replaceChildren();

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const bootView = readViewportSize();
  renderer.setSize(bootView.width, bootView.height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  ui.canvasHost.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, bootView.width / bootView.height, 0.1, 20000);
  const materials = createMaterials();
  const store = buildStoreEnvironment(level, materials);
  scene.fog = new THREE.FogExp2(store.fogColor, Math.min(level.environment?.fogDensity ?? 0.0032, 0.0032));

  const sun = new THREE.Vector3();
  sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(42), THREE.MathUtils.degToRad(118));
  const roomTexture = createRoomTexture(sun);
  scene.background = new THREE.Color(store.background);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(roomTexture);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.95;

  const hemi = new THREE.HemisphereLight(0xffe6c4, 0x6a4328, 0.7);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffe6c8, level.environment?.sunIntensity ?? 2.35);
  sunLight.position.copy(sun).multiplyScalar(26);
  sunLight.castShadow = true;
  const shadowSize = bootView.width < 700 ? 1024 : 2048;
  const shadowExtent = bootView.width < 700 ? 8.5 : 11;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 1.5;
  sunLight.shadow.camera.far = 52;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.00018;
  sunLight.shadow.normalBias = 0.028;
  sunLight.shadow.radius = 2.4;
  sunLight.target.position.set(0, 0, 0);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const fill = new THREE.DirectionalLight(0xf0d2ae, 0.48);
  fill.position.set(-8, 6, 10);
  scene.add(fill);

  const world = new RAPIER.World({ x: 0, y: -(level.tuning?.gravity ?? 18), z: 0 });
  configureWorld(world);
  const built = buildLevel(level, world, materials);
  const boardRoot = new THREE.Group();
  boardRoot.name = "board-tilt";
  const boardInner = new THREE.Group();
  boardInner.name = "board-inner";
  boardInner.add(built.group);
  boardRoot.add(boardInner);
  scene.add(boardRoot);
  scene.add(store.group);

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

  const hearGesture = (event: Event) => {
    audio.unlockFromGesture();
    musicArmed = true;
    if (holdingMotion) {
      void releaseMotionHold();
      return;
    }
    if (phase === "playing") audio.setMusicPlaying(true);
    if (dev || input.hasGyro()) return;
    void input.requestPermission().then((allowed) => {
      if (!allowed || phase !== "playing") return;
      input.start();
      input.calibrate();
    });
  };
  window.addEventListener("pointerdown", hearGesture);
  window.addEventListener("keydown", hearGesture);
  window.addEventListener("touchstart", hearGesture, { passive: true });
  window.addEventListener("touchend", hearGesture, { passive: true });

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
  let scoreSaved = false;
  let holeEntered = false;
  let blasting = false;
  let blastTimer = 0;
  let winTimer = 0;
  let advancing = false;
  let blastPeak = Number.NEGATIVE_INFINITY;
  let disposedRun = false;
  let musicArmed = false;
  let last = performance.now();
  let accumulator = 0;
  let raf = 0;
  let paused = false;
  let holdingMotion = false;
  let releasingMotion = false;
  let gyroWatch = 0;
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const sunOffset = sun.clone().multiplyScalar(26);
  const tiltPivot = new THREE.Vector3(level.spawn[0], level.spawn[1], level.spawn[2]);
  const coursePath = buildCoursePath(level);
  let headingYaw = courseHeadingAt(coursePath, { x: level.spawn[0], z: level.spawn[2] });
  let boardTilt = { x: 0, z: 0 };
  let lastWorldTilt = { x: 0, z: 0 };
  let grounded = true;
  let airView = 0;
  let rideSettled = false;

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
    ui.status.hidden = true;
    renderFail(ui, phase === "respawning" ? { reason: failReason, lives, levelId: level.id } : null);
    if (phase === "title" || phase === "levelselect") {
      renderStartCard(ui);
      void refreshBoard(true);
    } else if (phase === "won") {
      hideStartMenu();
      ui.menuBtn.hidden = true;
      renderWin(ui, {
        levelId: level.id,
        score: session.score,
        lives,
        timeLeft,
        nextLevel: false,
      });
      prepareScoreForm();
      void refreshBoard(false);
    } else if (phase === "gameover") {
      hideStartMenu();
      ui.menuBtn.hidden = true;
      renderGameOver(ui, { levelId: level.id, score: session.score });
      prepareScoreForm();
      void refreshBoard(false);
    } else {
      hideStartMenu();
      ui.menuBtn.hidden = true;
      hideResultOverlay(ui);
    }
    const hatsOnMenu = phase === "title" || phase === "levelselect";
    hatRack.root.hidden = !hatsOnMenu;
    hatRack.root.inert = !hatsOnMenu;
    hatRack.root.setAttribute("aria-hidden", hatsOnMenu ? "false" : "true");
    if (hatsOnMenu) hatRack.refresh(progress, onEquipHat);
    syncHud();
  };

  const resetBall = () => {
    const dropY = options.dropIn ? level.spawn[1] + 10 : level.spawn[1];
    ballBody.setTranslation({ x: level.spawn[0], y: dropY, z: level.spawn[2] }, true);
    ballBody.setLinvel({ x: 0, y: options.dropIn ? -2.4 : 0, z: 0 }, true);
    ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const boost of built.boosts) boost.armed = true;
    invuln = 0.7;
    holeEntered = false;
    blasting = false;
    blastTimer = 0;
    winTimer = 0;
    advancing = false;
    blastPeak = Number.NEGATIVE_INFINITY;
    grounded = false;
    airView = 0;
    rideSettled = false;
    headingYaw = courseHeadingAt(coursePath, { x: level.spawn[0], z: level.spawn[2] });
    boardTilt = { x: 0, z: 0 };
    lastWorldTilt = { x: 0, z: 0 };
    tiltPivot.set(level.spawn[0], level.spawn[1], level.spawn[2]);
    applyBoardVisualTilt(boardRoot, boardInner, tiltPivot, boardTilt);
    placeChaseCamera(
      camPos,
      look,
      level,
      {
        x: level.spawn[0],
        y: level.spawn[1],
        z: level.spawn[2],
      },
      headingYaw,
      boardTilt,
      coursePath,
    );
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
  };

  const loseLife = (reason: string) => {
    if (phase !== "playing" || invuln > 0) return;
    lives -= 1;
    failReason = reason;
    ui.playStatus.textContent = "";
    if (reason === "Fell off the course.") audio.playFall();
    else audio.playImpact(0.85);
    audio.setRolling(0, false);
    audio.setAir(0, false);
    if (lives <= 0) {
      lives = 0;
      elapsed = level.timeLimitSec - timeLeft;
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
    session.score += wonScore;
    const before = progress;
    persistProgress(recordLevelClear(level.id));
    unlockedThisWin = newlyUnlockedHats(before, progress);
    audio.playWin();
    if (nextLevelReady()) {
      options.onRequestLevel(level.id + 1, true, true, true);
      return;
    }
    setPhase("won");
  };

  const requestLevel = async (nextLevelId: number) => {
    if (nextLevelId === level.id) {
      void beginPlay();
      return;
    }
    const allowed = await input.requestPermission();
    if (!allowed) {
      renderStartCard(ui);
      return;
    }
    options.onRequestLevel(nextLevelId, true);
  };

  const needsMotionTap = () => motionPermissionRequired();

  const holdForMotionTap = () => {
    holdingMotion = true;
    releasingMotion = false;
    lives = level.lives;
    timeLeft = level.timeLimitSec;
    resetBall();
    failReason = "";
    ui.playStatus.hidden = false;
    ui.playStatus.textContent = "Tap";
    ui.overlay.hidden = true;
    setPhase("boot");
  };

  const releaseMotionHold = async () => {
    if (!holdingMotion || releasingMotion) return;
    releasingMotion = true;
    try {
      await input.requestPermission();
    } catch {
      // A denied or skipped prompt still starts the held run.
    }
    holdingMotion = false;
    releasingMotion = false;
    session.motionSettled = true;
    void beginPlay(true);
  };

  const beginPlay = async (skipPermission = false) => {
    holdingMotion = false;
    if (!skipPermission) {
      const allowed = await input.requestPermission();
      if (!allowed) {
        renderStartCard(ui);
        return;
      }
    }
    input.start();
    input.calibrate();
    if (level.id >= FIRST_LEVEL) persistProgress(recordLevelStart(level.id));
    session.motionSettled = true;
    lives = level.lives;
    timeLeft = level.timeLimitSec;
    resetBall();
    failReason = "";
    ui.playStatus.hidden = true;
    ui.playStatus.textContent = "";
    setPhase("playing");
    window.clearTimeout(gyroWatch);
    window.clearTimeout(failTimer);
  };

  const startRun = async () => {
    const allowed = await input.requestPermission();
    if (!allowed) {
      renderStartCard(ui);
      return;
    }
    if (level.id === FIRST_LEVEL && phase === "title") {
      void beginPlay(true);
      return;
    }
    options.onRequestLevel(FIRST_LEVEL, true);
  };

  bindStartMenu(ui, {
    play: () => {
      audio.unlockFromGesture();
      audio.playMenu();
      void startRun();
    },
    continueRun: () => {
      audio.unlockFromGesture();
      audio.playMenu();
      void startRun();
    },
    openLevels: () => {},
    closeLevels: () => {},
    pickLevel: () => {
      void startRun();
    },
  });

  ui.primary.onclick = () => {
    audio.unlockFromGesture();
    audio.playMenu();
    if (phase === "won" || phase === "gameover") {
      options.onRequestLevel(FIRST_LEVEL, false);
      return;
    }
    if (phase === "title") {
      void startRun();
    }
  };

  ui.menuBtn.onclick = () => {
    audio.playMenu();
    if (phase === "won" || phase === "gameover") options.onRequestLevel(FIRST_LEVEL, false);
  };

  ui.form.onsubmit = (event) => {
    event.preventDefault();
    void submitScore();
  };

  function prepareScoreForm(): void {
    ui.form.hidden = false;
    if (!ui.name.value.trim()) ui.name.value = readLastPlayerName();
    ui.name.disabled = scoreSaved;
    ui.save.disabled = scoreSaved || savingScore;
    ui.save.textContent = scoreSaved ? "Saved" : "Save Score";
  }

  async function submitScore(): Promise<void> {
    if (savingScore || scoreSaved || (phase !== "gameover" && phase !== "won")) return;
    const name = ui.name.value.trim();
    persistLastPlayerName(name);
    savingScore = true;
    ui.save.disabled = true;
    try {
      const result = await saveClientScore({
        name,
        score: session.score,
        level: level.id,
        timeMs: Math.min(120000, Math.max(0, Math.round(elapsed * 1000))),
        lives: phase === "gameover" ? 0 : lives,
      });
      if (!result.ok) {
        ui.status.hidden = false;
        ui.status.textContent = result.error;
        ui.save.disabled = false;
        return;
      }
      scoreSaved = true;
      ui.name.disabled = true;
      ui.save.textContent = "Saved";
      await refreshBoard(false);
      if (result.source === "device") {
        ui.status.hidden = false;
        ui.status.textContent = "Scores are saved on this device. GitHub Pages cannot run the score server.";
      } else {
        ui.status.hidden = false;
        ui.status.textContent = "Score saved.";
      }
    } catch {
      ui.status.hidden = false;
      ui.status.textContent = "Could not save the score.";
      ui.save.disabled = false;
    } finally {
      savingScore = false;
      if (!scoreSaved) ui.save.disabled = false;
    }
  }

  async function refreshBoard(topScores: boolean): Promise<void> {
    try {
      const board = topScores ? await listTopClientScores() : await listClientScores(level.id);
      ui.board.replaceChildren();
      for (const row of board.scores) {
        const item = document.createElement("li");
        item.textContent = `${row.name} ${row.score}`;
        ui.board.appendChild(item);
      }
      if (board.note && (phase === "title" || phase === "gameover" || phase === "won")) {
        ui.status.hidden = false;
        ui.status.textContent = board.note;
      }
    } catch {
      ui.board.replaceChildren();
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
        if (isWallContact(world, ballCollider, other)) {
          if (speed > 0.38) audio.playWallClack(Math.min(1, speed / 3.6));
        } else if (Math.abs(vel.y) > 1.1) {
          audio.playImpact(Math.min(1, speed / 4.5));
        }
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
    const insideHole = Math.hypot(holeDx, holeDz) < level.goal.radius;
    if (!holeEntered && insideHole && pos.y < level.goal.position[1] + BALL_RADIUS + 0.06) enterHole();
    // Tray floor catch: ball rest height is floorY + radius, which sits above killY.
    // floorY + 0.52 matches the earlier working check and stays below every course and loop.
    const trayFloor = level.tray ? level.tray.floorY + 0.52 : Math.min(level.killY, built.mazeFloorY - 0.4);
    if (!holeEntered && !insideHole && pos.y < trayFloor) loseLife("Fell off the course.");
  };

  const enterHole = () => {
    if (holeEntered || phase !== "playing") return;
    holeEntered = true;
    blastTimer = 0.5;
    winTimer = 3.4;
    const pos = ballBody.translation();
    const dropY = Math.min(pos.y, level.goal.position[1] - 0.08);
    ballBody.setTranslation({ x: level.goal.position[0], y: dropY, z: level.goal.position[2] }, true);
    ballBody.setLinvel({ x: 0, y: -3.4, z: 0 }, true);
    ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    ui.playStatus.textContent = "";
  };

  const launchFromHole = () => {
    blasting = true;
    const depth = level.goal.depth ?? 1.15;
    const floorY = level.goal.position[1] - depth + 0.04 + BALL_RADIUS;
    const speed = skyLaunchSpeed(level.goal.blast ?? 12, level.tuning?.gravity ?? 18, floorY, containmentTop(level));
    const pos = ballBody.translation();
    ballBody.setTranslation(
      { x: level.goal.position[0], y: Math.max(pos.y, floorY + 0.03), z: level.goal.position[2] },
      true,
    );
    ballBody.setLinvel({ x: 0, y: speed, z: 0 }, true);
    ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    audio.playFlight();
    ui.playStatus.textContent = "";
  };

  const advanceAfterBlast = () => {
    if (advancing || phase !== "playing" || !blasting) return;
    advancing = true;
    persistProgress(recordLevelClear(level.id));
    const nextId = level.id + 1;
    if (hasLevel(nextId)) {
      const timeBonus = Math.round(timeLeft * 10);
      wonScore = timeBonus + lives * 500;
      elapsed = level.timeLimitSec - timeLeft;
      audio.playWin();
      session.score += wonScore;
      window.setTimeout(() => {
        if (!disposedRun) options.onRequestLevel(nextId, true, true, true);
      }, 0);
      return;
    }
    win();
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
        const rimTop = containmentTop(level);
        const skyY = Number.isFinite(rimTop) ? rimTop + 2.4 : level.goal.position[1] + 4;
        blastPeak = Math.max(blastPeak, ballBody.translation().y);
        const clearOfTray = blastPeak > skyY;
        const comingDown = ballBody.linvel().y < -0.6 && ballBody.translation().y < blastPeak - 0.7;
        if (blasting && ((clearOfTray && comingDown) || winTimer <= 0)) {
          advanceAfterBlast();
          return;
        }
      }
      invuln = Math.max(0, invuln - dt);
      if (timeLeft <= 0) {
        timeLeft = 0;
        loseLife("Time ran out.");
      }
      const tilt = holeEntered ? { x: 0, z: 0 } : input.sample();
      lastWorldTilt = tiltToWorld(tilt.x, tilt.z, headingYaw);
      accumulator += dt;
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 15) {
        stepPhysics(lastWorldTilt.x, lastWorldTilt.z);
        accumulator -= FIXED_DT;
        steps++;
      }
      syncHud();
      const rollingVel = ballBody.linvel();
      const rollingSpeed = Math.hypot(rollingVel.x, rollingVel.z);
      const airSpeed = Math.hypot(rollingVel.x, rollingVel.y, rollingVel.z);
      grounded = false;
      world.contactPairsWith(ballCollider, (other) => {
        if (!other.isSensor()) grounded = true;
      });
      if (grounded) rideSettled = true;
      audio.setRolling(rollingSpeed, grounded && !holeEntered);
      audio.setAir(airSpeed, blasting || !grounded);
      audio.setMusicPlaying(musicArmed && !paused);
    } else {
      // Pause freezes the ball, but the tray still follows the current tilt so a
      // held bank stays visible and a released tilt can settle the board.
      if (paused) {
        const tilt = input.sample();
        lastWorldTilt = tiltToWorld(tilt.x, tilt.z, headingYaw);
      } else {
        lastWorldTilt = { x: 0, z: 0 };
      }
      audio.setRolling(0, false);
      audio.setAir(0, false);
      audio.setMusicPlaying(false);
    }

    const pos = ballBody.translation();
    const rot = ballBody.rotation();
    armadillo.position.set(pos.x, pos.y, pos.z);
    armadillo.quaternion.set(rot.x, rot.y, rot.z, rot.w);

    const trayFloor = level.tray ? level.tray.floorY + 0.52 : Math.min(level.killY, built.mazeFloorY - 0.4);
    if (pos.y >= trayFloor) tiltPivot.set(pos.x, pos.y, pos.z);
    else tiltPivot.set(pos.x, tiltPivot.y, pos.z);
    const vel = ballBody.linvel();
    // Hold the chase heading while paused so a mid-turn view stays behind the
    // direction the ball was traveling.
    if (!paused) {
      headingYaw = updateChaseHeading(headingYaw, coursePath, pos, vel.x, vel.z, dt);
    }
    boardTilt = smoothBoardTilt(boardTilt, boardTiltTarget(lastWorldTilt, level.tuning?.tiltDegrees ?? 24), dt);
    applyBoardVisualTilt(boardRoot, boardInner, tiltPivot, boardTilt);

    const wantAir = rideSettled && !grounded && !holeEntered ? 1 : 0;
    // Drop in as soon as the ball leaves a ramp so the gap stays readable
    // for the short hop before the ball lands.
    if (wantAir) airView = 1;
    else airView += (0 - airView) * (1 - Math.exp(-8 * dt));
    placeChaseCamera(camPos, look, level, pos, headingYaw, boardTilt, coursePath, airView);
    const follow = blasting ? 1 - Math.pow(0.00002, dt) : 1 - Math.exp(-16 * dt);
    camera.position.lerp(camPos, follow);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    sunLight.position.set(pos.x + sunOffset.x, pos.y + sunOffset.y, pos.z + sunOffset.z);
    sunLight.target.position.set(pos.x, pos.y, pos.z);

    renderer.render(scene, camera);
  };

  applyBoardVisualTilt(boardRoot, boardInner, tiltPivot, boardTilt);
  placeChaseCamera(
    camPos,
    look,
    level,
    {
      x: level.spawn[0],
      y: level.spawn[1],
      z: level.spawn[2],
    },
    headingYaw,
    boardTilt,
    coursePath,
  );
  camera.position.copy(camPos);
  camera.up.set(0, 1, 0);
  camera.lookAt(look);
  if (options.autoStart && needsMotionTap() && !session.motionSettled) holdForMotionTap();
  else if (options.autoStart) void beginPlay(true);
  else setPhase("title");
  raf = requestAnimationFrame(frame);

  if (dev) {
    window.__DILLO_TEST__ = {
      ready: true,
      start: () => beginPlay(true),
      setTilt: (x, z) => input.setDevTilt(x, z),
      setTimeLeft: (seconds: number) => {
        timeLeft = seconds;
        syncHud();
      },
      loseLife: (reason = "Fell off the course.") => {
        loseLife(reason);
      },
      winNow: () => {
        if (!holeEntered) enterHole();
        if (!blasting) launchFromHole();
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
        options.onRequestLevel(nextId, true, true);
      },
      loadQuarterTurn: () => {
        options.onRequestQuarterTurn();
      },
      state: () => {
        const pos = ballBody.translation();
        return {
          phase,
          lives,
          timeLeft,
          level: level.id,
          score: session.score || wonScore,
          failReason,
          position: { x: pos.x, y: pos.y, z: pos.z },
          gyro: input.hasGyro(),
          highestLevelReached: progress.highestLevelReached,
          unlockedHats: progress.unlockedHats,
          equippedHat: progress.equippedHat,
          holeEntered,
          blasting,
          audioReady: audio.ready,
          musicActive: audio.musicActive,
          headingYaw,
          camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          look: { x: look.x, y: look.y, z: look.z },
          boardTilt: { x: boardTilt.x, z: boardTilt.z },
          worldTilt: { ...lastWorldTilt },
          grounded,
          airView,
        };
      },
    };
  }

  return () => {
    disposedRun = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(gyroWatch);
    window.clearTimeout(failTimer);
    unbindViewport();
    unlockGestures();
    window.removeEventListener("pointerdown", hearGesture);
    window.removeEventListener("keydown", hearGesture);
    window.removeEventListener("touchstart", hearGesture);
    window.removeEventListener("touchend", hearGesture);
    audio.dispose();
    input.stop();
    events.free();
    world.free();
    roomTexture.dispose();
    envTarget.dispose();
    pmrem.dispose();
    store.dispose();
    renderer.dispose();
  };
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

function isWallContact(world: RAPIER.World, ball: RAPIER.Collider, otherHandle: number): boolean {
  const other = world.getCollider(otherHandle);
  if (!other || other.isSensor()) return false;
  let wall = false;
  world.contactPair(ball, other, (manifold) => {
    const normal = manifold.normal();
    if (Math.abs(normal.y) < 0.58) wall = true;
  });
  return wall;
}

