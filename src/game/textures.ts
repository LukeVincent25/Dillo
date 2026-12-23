import * as THREE from "three";

function canvasTexture(
  size: number,
  paint: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat: [number, number] = [1, 1],
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  paint(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function woodAlbedo(base: string, dark: string, repeat: [number, number]): THREE.CanvasTexture {
  return canvasTexture(
    512,
    (ctx, size) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, size, size);
      const wash = ctx.createLinearGradient(0, 0, size, size);
      wash.addColorStop(0, "rgba(255, 236, 200, 0.16)");
      wash.addColorStop(0.5, "rgba(90, 52, 24, 0.05)");
      wash.addColorStop(1, "rgba(40, 22, 10, 0.12)");
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 72; i++) {
        const y = (i / 72) * size + Math.sin(i * 1.3) * 2;
        ctx.strokeStyle = i % 4 === 0 ? dark : "rgba(92, 58, 28, 0.22)";
        ctx.globalAlpha = i % 5 === 0 ? 0.55 : 0.28;
        ctx.lineWidth = 0.8 + (i % 3) * 0.45;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 6) {
          const wobble = Math.sin(x * 0.028 + i) * 1.6 + Math.sin(x * 0.009 + i * 0.35) * 3.2;
          if (x === 0) ctx.moveTo(x, y + wobble);
          else ctx.lineTo(x, y + wobble);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(60, 34, 16, ${Math.random() * 0.06})`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 1.2, 2.4);
      }
      const plank = size / 5;
      ctx.strokeStyle = "rgba(48, 28, 14, 0.28)";
      ctx.lineWidth = 1.4;
      for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * plank);
        ctx.lineTo(size, i * plank);
        ctx.stroke();
      }
    },
    repeat,
  );
}

export function woodRoughness(): THREE.CanvasTexture {
  const texture = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#b0b0b0";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2200; i++) {
      const v = 120 + Math.floor(Math.random() * 90);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 6);
    }
  });
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

export function shellAlbedo(): THREE.CanvasTexture {
  return canvasTexture(512, (ctx, size) => {
    const gradient = ctx.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, "#a67c48");
    gradient.addColorStop(0.5, "#866038");
    gradient.addColorStop(1, "#6a4a2a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    const cols = 14;
    const rows = 18;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = ((col + (row % 2) * 0.5) / cols) * size;
        const y = (row / rows) * size;
        const w = size / cols - 3;
        const h = size / rows - 3;
        ctx.fillStyle = row % 2 === 0 ? "rgba(92, 64, 34, 0.35)" : "rgba(214, 180, 122, 0.28)";
        roundRect(ctx, x, y, w, h, 4);
        ctx.fill();
        ctx.strokeStyle = "rgba(62, 40, 20, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }, [2, 1]);
}

export function dirtAlbedo(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = "#4e5a38";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 4000; i++) {
        const shade = 70 + Math.floor(Math.random() * 70);
        ctx.fillStyle = `rgba(${shade}, ${shade - 16}, ${shade - 32}, 0.35)`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
      }
    },
    [28, 28],
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
