import { FIRST_LEVEL, LEVEL_SLOT_COUNT, LEVELS } from "@/levels";
import {
  continueLevelId,
  hasProgress,
  isLevelInstalled,
  isLevelUnlocked,
  loadProgress,
  type CampaignProgress,
} from "./progress";

export type StartMenuView = "home" | "levels";

export type StartMenuActions = {
  play: () => void;
  continueRun: () => void;
  openLevels: () => void;
  closeLevels: () => void;
  pickLevel: (levelId: number) => void;
};

export type StartMenuUi = {
  overlay: HTMLElement;
  title: HTMLElement;
  copy: HTMLElement;
  home: HTMLElement;
  play: HTMLButtonElement;
  continueBtn: HTMLButtonElement;
  levelsBtn: HTMLButtonElement;
  levelsPanel: HTMLElement;
  levelList: HTMLElement;
  levelsBack: HTMLButtonElement;
  menuBtn: HTMLButtonElement;
};

export function bindStartMenu(ui: StartMenuUi, actions: StartMenuActions): void {
  ui.play.onclick = () => actions.play();
  ui.continueBtn.onclick = () => actions.continueRun();
  ui.levelsBtn.onclick = () => actions.openLevels();
  ui.levelsBack.onclick = () => actions.closeLevels();
  ui.levelList.onclick = (event) => {
    const button = (event.target as HTMLElement | null)?.closest("button[data-level-id]");
    if (!(button instanceof HTMLButtonElement) || button.disabled) return;
    const levelId = Number(button.dataset.levelId);
    if (Number.isInteger(levelId)) actions.pickLevel(levelId);
  };
}

export function renderStartMenu(ui: StartMenuUi, view: StartMenuView, progress: CampaignProgress = loadProgress()): void {
  ui.overlay.hidden = false;
  ui.home.hidden = view !== "home";
  ui.levelsPanel.hidden = view !== "levels";
  ui.play.hidden = view !== "home";
  ui.continueBtn.hidden = view !== "home" || !hasProgress(progress);
  ui.levelsBtn.hidden = view !== "home";
  ui.menuBtn.hidden = true;

  if (view === "home") {
    ui.title.textContent = "Dillo";
    ui.copy.textContent =
      "A rolled armadillo, a wooden course, and your phone. Tilt to roll. There are no on-screen arrows.";
    ui.play.textContent = "Play";
    ui.continueBtn.textContent = continueLabel(progress);
    ui.levelsBtn.textContent = "Levels";
    return;
  }

  ui.title.textContent = "Levels";
  ui.copy.textContent = "Pick an unlocked course. Later courses open after you clear the one before them.";
  renderLevelList(ui.levelList, progress);
}

export function playLevelId(): number {
  return FIRST_LEVEL;
}

export function continuePlayLevelId(progress: CampaignProgress = loadProgress()): number {
  return continueLevelId(progress);
}

function continueLabel(progress: CampaignProgress): string {
  const levelId = continueLevelId(progress);
  const level = LEVELS[levelId];
  return level ? `Continue · ${level.name}` : `Continue · Level ${levelId}`;
}

function renderLevelList(list: HTMLElement, progress: CampaignProgress): void {
  list.replaceChildren();
  for (let id = FIRST_LEVEL; id <= LEVEL_SLOT_COUNT; id++) {
    const installed = isLevelInstalled(id);
    const unlocked = isLevelUnlocked(id, progress);
    const playable = installed && unlocked;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "level-pick";
    button.dataset.levelId = String(id);
    button.disabled = !playable;
    const name = LEVELS[id]?.name;
    if (playable) {
      button.textContent = `${id}. ${name}`;
    } else if (!installed) {
      button.textContent = `${id}. Coming later`;
    } else {
      button.textContent = `${id}. ${name} · Locked`;
    }
    list.appendChild(button);
  }
}
