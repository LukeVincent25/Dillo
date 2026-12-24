import { HATS, type HatId } from "./hats";
import type { PlayerProgress } from "./progress";

export type HatRack = {
  root: HTMLElement;
  refresh: (
    progress: PlayerProgress,
    onEquip: (hatId: HatId | null) => void,
    newlyUnlocked?: readonly HatId[],
  ) => void;
};

const ICONS: Record<HatId | "none", string> = {
  none: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="26" r="13" fill="#8d6840"/>
      <path d="M14 26c0-6 4.5-11 10-11s10 5 10 11" fill="none" stroke="#c4a06a" stroke-width="2"/>
    </svg>
  `,
  bandana: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="27" r="12" fill="#8d6840"/>
      <path d="M12 24c3-3 8-5 12-5s9 2 12 5" fill="none" stroke="#c44536" stroke-width="5" stroke-linecap="round"/>
      <circle cx="33" cy="26" r="3.2" fill="#c44536"/>
    </svg>
  `,
  straw: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <ellipse cx="24" cy="28" rx="18" ry="5" fill="#d7b56a"/>
      <path d="M16 27c0-8 3.5-13 8-13s8 5 8 13" fill="#e4c57a"/>
      <rect x="16" y="25" width="16" height="3" rx="1.5" fill="#3f6b3a"/>
    </svg>
  `,
  cowboy: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <ellipse cx="24" cy="30" rx="19" ry="5.5" fill="#6b4423"/>
      <path d="M16 28c1-9 4-14 8-14s7 5 8 14" fill="#7a5230"/>
      <path d="M18 16c2 3 4 4 6 4s4-1 6-4" fill="none" stroke="#5a381c" stroke-width="2"/>
      <rect x="17" y="26" width="14" height="3" rx="1.5" fill="#c6a15a"/>
    </svg>
  `,
  tophat: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <ellipse cx="24" cy="34" rx="16" ry="4" fill="#1c1c20"/>
      <rect x="16" y="12" width="16" height="22" rx="2" fill="#24242a"/>
      <rect x="16" y="28" width="16" height="3.5" fill="#8b1e3f"/>
    </svg>
  `,
  crown: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M8 32 L12 16 L18 26 L24 12 L30 26 L36 16 L40 32 Z" fill="#e0b84a"/>
      <rect x="10" y="30" width="28" height="6" rx="2" fill="#c9a03a"/>
      <circle cx="18" cy="33" r="1.6" fill="#2f6fed"/>
      <circle cx="24" cy="33" r="1.6" fill="#2f6fed"/>
      <circle cx="30" cy="33" r="1.6" fill="#2f6fed"/>
    </svg>
  `,
};

export function mountHatRack(host: HTMLElement): HatRack {
  const root = document.createElement("div");
  root.className = "hat-rack";
  root.dataset.hatRack = "";
  root.hidden = true;
  root.inert = true;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `<div class="hat-list" data-hat-list></div>`;
  const list = root.querySelector("[data-hat-list]") as HTMLElement;
  host.appendChild(root);

  const refresh = (
    progress: PlayerProgress,
    onEquip: (hatId: HatId | null) => void,
    newlyUnlocked: readonly HatId[] = [],
  ) => {
    list.replaceChildren();
    list.appendChild(hatButton("none", progress.equippedHat === null, false, false, () => onEquip(null)));
    for (const hat of HATS) {
      const unlocked = progress.unlockedHats.includes(hat.id);
      const button = hatButton(
        hat.id,
        progress.equippedHat === hat.id,
        !unlocked,
        newlyUnlocked.includes(hat.id),
        () => {
          if (unlocked) onEquip(hat.id);
        },
      );
      button.dataset.hatId = hat.id;
      list.appendChild(button);
    }
  };

  return { root, refresh };
}

function hatButton(
  id: HatId | "none",
  pressed: boolean,
  disabled: boolean,
  fresh: boolean,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = fresh ? "hat-choice hat-fresh" : "hat-choice";
  button.innerHTML = ICONS[id];
  button.disabled = disabled;
  button.setAttribute("aria-pressed", pressed ? "true" : "false");
  button.addEventListener("click", onClick);
  return button;
}
