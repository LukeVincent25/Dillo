import type { StartMenuUi } from "./startMenu";
import type { GamePhase } from "./types";

export type GameHud = StartMenuUi & {
  canvasHost: HTMLElement;
  lives: HTMLElement;
  livesCount: HTMLElement;
  timer: HTMLElement;
  timerBox: HTMLElement;
  level: HTMLElement;
  banner: HTMLElement;
  overlay: HTMLElement;
  eyebrow: HTMLElement;
  title: HTMLElement;
  copy: HTMLElement;
  primary: HTMLButtonElement;
  form: HTMLFormElement;
  name: HTMLInputElement;
  board: HTMLOListElement;
  status: HTMLElement;
  playStatus: HTMLElement;
  failLayer: HTMLElement;
  failTitle: HTMLElement;
  failCopy: HTMLElement;
  card: HTMLElement;
};

export type PlayHudState = {
  phase: GamePhase;
  levelId: number;
  lives: number;
  maxLives: number;
  timeLeft: number;
};

export function mountGameHud(root: HTMLElement, dev: boolean): GameHud {
  root.innerHTML = `
    <div class="canvas-host"></div>
    <div class="banner" hidden>
      <div>
        <span class="kicker">Level</span>
        <strong data-level></strong>
      </div>
      <div>
        <span class="kicker">Lives</span>
        <strong data-lives-count></strong>
        <div class="life-pips" data-lives aria-hidden="true"></div>
      </div>
      <div data-timer-box>
        <span class="kicker">Time</span>
        <strong data-timer></strong>
      </div>
    </div>
    <p class="status-line" data-play-status></p>
    <div class="fail-layer" data-fail hidden aria-live="assertive">
      <div class="card result-card">
        <p class="eyebrow">Life lost</p>
        <h1 data-fail-title>Failed</h1>
        <p data-fail-copy></p>
      </div>
    </div>
    <div class="overlay">
      <div class="card">
        <p class="eyebrow" data-eyebrow>Tilt marble</p>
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
  return {
    canvasHost: root.querySelector(".canvas-host") as HTMLElement,
    lives: root.querySelector("[data-lives]") as HTMLElement,
    livesCount: root.querySelector("[data-lives-count]") as HTMLElement,
    timer: root.querySelector("[data-timer]") as HTMLElement,
    timerBox: root.querySelector("[data-timer-box]") as HTMLElement,
    level: root.querySelector("[data-level]") as HTMLElement,
    banner: root.querySelector(".banner") as HTMLElement,
    overlay: root.querySelector(".overlay") as HTMLElement,
    eyebrow: root.querySelector("[data-eyebrow]") as HTMLElement,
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
    failLayer: root.querySelector("[data-fail]") as HTMLElement,
    failTitle: root.querySelector("[data-fail-title]") as HTMLElement,
    failCopy: root.querySelector("[data-fail-copy]") as HTMLElement,
    card: root.querySelector(".overlay .card") as HTMLElement,
  };
}

export function formatTimer(timeLeft: number): string {
  const whole = Math.max(0, Math.ceil(timeLeft));
  const minutes = Math.floor(whole / 60);
  const seconds = String(whole % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function renderPlayHud(hud: GameHud, state: PlayHudState): void {
  const lives = Math.max(0, state.lives);
  hud.level.textContent = String(state.levelId);
  hud.livesCount.textContent = String(lives);
  hud.lives.setAttribute("aria-label", `${lives} ${lives === 1 ? "life" : "lives"} left`);
  hud.lives.replaceChildren();
  for (let i = 0; i < state.maxLives; i += 1) {
    const pip = document.createElement("span");
    if (i < lives) pip.className = "on";
    hud.lives.appendChild(pip);
  }
  hud.timer.textContent = formatTimer(state.timeLeft);
  hud.timerBox.classList.toggle("urgent", state.timeLeft <= 15 && state.phase === "playing");
  hud.banner.hidden = state.phase === "title" || state.phase === "boot" || state.phase === "levelselect";
  hud.banner.setAttribute(
    "aria-label",
    `Level ${state.levelId}, ${lives} lives, ${formatTimer(state.timeLeft)} left`,
  );
}

export function renderFail(
  hud: GameHud,
  state: { reason: string; lives: number; levelId: number } | null,
): void {
  if (!state) {
    hud.failLayer.hidden = true;
    hud.failCopy.textContent = "";
    return;
  }
  const lives = Math.max(0, state.lives);
  hud.failLayer.hidden = false;
  hud.failTitle.textContent = "Failed";
  hud.failCopy.textContent = `${state.reason} ${lives} ${lives === 1 ? "life" : "lives"} left on level ${state.levelId}.`;
}

export function renderWin(
  hud: GameHud,
  state: { levelId: number; score: number; lives: number; timeLeft: number; unlockNote?: string; nextLevel?: boolean },
): void {
  hud.overlay.hidden = false;
  hud.overlay.dataset.result = "win";
  hud.eyebrow.textContent = "Win";
  hud.title.textContent = `Level ${state.levelId} clear`;
  hud.copy.textContent = `You reached the goal with ${formatTimer(state.timeLeft)} left and ${state.lives} ${state.lives === 1 ? "life" : "lives"} remaining. Score ${state.score}.${state.unlockNote ?? ""}`;
  hud.primary.hidden = false;
  hud.primary.textContent = state.nextLevel ? "Next level" : "Play again";
  hud.form.hidden = false;
  hud.board.hidden = false;
}

export function renderGameOver(hud: GameHud, state: { levelId: number }): void {
  hud.overlay.hidden = false;
  hud.overlay.dataset.result = "gameover";
  hud.eyebrow.textContent = "Run ended";
  hud.title.textContent = "Game over";
  hud.copy.textContent = `Out of lives on level ${state.levelId}.`;
  hud.primary.hidden = false;
  hud.primary.textContent = "Try again";
  hud.form.hidden = true;
  hud.board.hidden = true;
}

export function hideResultOverlay(hud: GameHud): void {
  hud.overlay.hidden = true;
  delete hud.overlay.dataset.result;
}
