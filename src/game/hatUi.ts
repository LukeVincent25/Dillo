import { HATS, type HatId } from "./hats";
import { hatUnlockLabel, type PlayerProgress } from "./progress";

export type HatRack = {
  root: HTMLElement;
  refresh: (progress: PlayerProgress, onEquip: (hatId: HatId | null) => void) => void;
};

export function mountHatRack(card: HTMLElement): HatRack {
  const root = document.createElement("div");
  root.className = "hat-rack";
  root.dataset.hatRack = "";
  root.hidden = true;
  root.innerHTML = `
    <p class="hat-label">Hats</p>
    <div class="hat-list" data-hat-list></div>
  `;
  const list = root.querySelector("[data-hat-list]") as HTMLElement;
  const home = card.querySelector("[data-home]");
  const primary = card.querySelector("[data-primary]");
  if (home) card.insertBefore(root, home);
  else if (primary) card.insertBefore(root, primary);
  else card.appendChild(root);

  const refresh = (progress: PlayerProgress, onEquip: (hatId: HatId | null) => void) => {
    list.replaceChildren();
    list.appendChild(hatButton("None", progress.equippedHat === null, false, () => onEquip(null)));
    for (const hat of HATS) {
      const unlocked = progress.unlockedHats.includes(hat.id);
      const button = hatButton(
        unlocked ? hat.name : `${hat.name} · ${hatUnlockLabel(hat.id)}`,
        progress.equippedHat === hat.id,
        !unlocked,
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
  label: string,
  pressed: boolean,
  disabled: boolean,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hat-choice";
  button.textContent = label;
  button.disabled = disabled;
  button.setAttribute("aria-pressed", pressed ? "true" : "false");
  button.addEventListener("click", onClick);
  return button;
}
