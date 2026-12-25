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
  save: HTMLButtonElement;
  board: HTMLOListElement;
  status: HTMLElement;
  playStatus: HTMLElement;
  failLayer: HTMLElement;
  failTitle: HTMLElement;
  failCopy: HTMLElement;
  card: HTMLElement;
  scoreValue: HTMLElement;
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
        <strong data-level></strong>
      </div>
      <div>
        <strong data-lives-count></strong>
        <div class="life-pips" data-lives aria-hidden="true"></div>
      </div>
      <div data-timer-box>
        <strong data-timer></strong>
      </div>
    </div>
    <p class="status-line" data-play-status hidden></p>
    <div class="fail-layer" data-fail hidden aria-hidden="true">
      <h1 data-fail-title hidden></h1>
      <p data-fail-copy hidden></p>
    </div>
    <div class="overlay" hidden>
      <div class="card start-card">
        <p class="eyebrow" data-eyebrow hidden></p>
        <h1 data-title hidden></h1>
        <p data-copy hidden></p>
        <div class="menu-actions" data-home hidden>
          <button type="button" data-play hidden></button>
          <button type="button" class="secondary" data-continue hidden></button>
          <button type="button" class="secondary" data-levels hidden></button>
        </div>
        <div class="levels-panel" data-levels-panel hidden>
          <div class="level-list" data-level-list></div>
          <button type="button" class="secondary" data-levels-back hidden></button>
        </div>
        <strong class="score-value" data-score hidden></strong>
        <button type="button" data-primary>Start</button>
        <button type="button" class="secondary" data-menu hidden></button>
        <form data-form hidden>
          <label for="dillo-player-name">Name</label>
          <input
            id="dillo-player-name"
            data-name
            name="name"
            maxlength="16"
            autocomplete="nickname"
            autocapitalize="words"
            spellcheck="false"
            enterkeyhint="done"
            placeholder="Your name"
          />
          <button type="submit" data-save>Save Score</button>
        </form>
        <ol data-board hidden></ol>
        <p class="status" data-status hidden></p>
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
    save: root.querySelector("[data-save]") as HTMLButtonElement,
    board: root.querySelector("[data-board]") as HTMLOListElement,
    status: root.querySelector("[data-status]") as HTMLElement,
    playStatus: root.querySelector("[data-play-status]") as HTMLElement,
    failLayer: root.querySelector("[data-fail]") as HTMLElement,
    failTitle: root.querySelector("[data-fail-title]") as HTMLElement,
    failCopy: root.querySelector("[data-fail-copy]") as HTMLElement,
    card: root.querySelector(".overlay .card") as HTMLElement,
    scoreValue: root.querySelector("[data-score]") as HTMLElement,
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
  hud.lives.replaceChildren();
  for (let i = 0; i < state.maxLives; i += 1) {
    const pip = document.createElement("span");
    if (i < lives) pip.className = "on";
    hud.lives.appendChild(pip);
  }
  hud.timer.textContent = formatTimer(state.timeLeft);
  hud.timerBox.classList.toggle("urgent", state.timeLeft <= 15 && state.phase === "playing");
  hud.banner.hidden = state.phase === "title" || state.phase === "levelselect";
}

export function renderFail(hud: GameHud, state: { reason: string; lives: number; levelId: number } | null): void {
  hud.failLayer.hidden = !state;
}

export function renderWin(
  hud: GameHud,
  state: { levelId: number; score: number; lives: number; timeLeft: number; unlockNote?: string; nextLevel?: boolean },
): void {
  hud.overlay.hidden = false;
  hud.overlay.dataset.result = "win";
  hud.eyebrow.hidden = true;
  hud.title.hidden = true;
  hud.copy.hidden = true;
  hud.scoreValue.hidden = false;
  hud.scoreValue.textContent = String(state.score);
  hud.primary.hidden = false;
  hud.primary.textContent = "Start";
  showScoreForm(hud);
  hud.board.hidden = false;
}

export function renderGameOver(hud: GameHud, state: { levelId: number; score: number }): void {
  hud.overlay.hidden = false;
  hud.overlay.dataset.result = "gameover";
  hud.eyebrow.hidden = true;
  hud.title.hidden = true;
  hud.copy.hidden = true;
  hud.scoreValue.hidden = false;
  hud.scoreValue.textContent = String(state.score);
  hud.primary.hidden = false;
  hud.primary.textContent = "Start";
  showScoreForm(hud);
  hud.board.hidden = false;
}

function showScoreForm(hud: GameHud): void {
  hud.form.hidden = false;
  hud.name.disabled = false;
  hud.save.disabled = false;
  hud.save.textContent = "Save Score";
}

export function hideResultOverlay(hud: GameHud): void {
  hud.overlay.hidden = true;
  delete hud.overlay.dataset.result;
}

export function renderStartCard(hud: GameHud): void {
  hud.overlay.hidden = false;
  delete hud.overlay.dataset.result;
  hud.eyebrow.hidden = true;
  hud.title.hidden = true;
  hud.copy.hidden = true;
  hud.scoreValue.hidden = true;
  hud.home.hidden = true;
  hud.levelsPanel.hidden = true;
  hud.play.hidden = true;
  hud.continueBtn.hidden = true;
  hud.levelsBtn.hidden = true;
  hud.levelsBack.hidden = true;
  hud.menuBtn.hidden = true;
  hud.form.hidden = true;
  hud.board.hidden = false;
  hud.status.hidden = true;
  hud.primary.hidden = false;
  hud.primary.textContent = "Start";
}
