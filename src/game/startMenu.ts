import { FIRST_LEVEL } from "@/levels";
import { loadProgress, type CampaignProgress } from "./progress";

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
}

export function renderStartMenu(ui: StartMenuUi, _view: StartMenuView, _progress: CampaignProgress = loadProgress()): void {
  ui.overlay.hidden = false;
  ui.home.hidden = true;
  ui.levelsPanel.hidden = true;
  ui.play.hidden = true;
  ui.continueBtn.hidden = true;
  ui.levelsBtn.hidden = true;
  ui.menuBtn.hidden = true;
  ui.title.hidden = true;
  ui.copy.hidden = true;
}

export function playLevelId(): number {
  return FIRST_LEVEL;
}
