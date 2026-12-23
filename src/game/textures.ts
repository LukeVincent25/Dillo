import * as THREE from "three";

type RGB = [number, number, number];

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(x: number, y: number, seed: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo = 0, hi = 1): number {
  return Math.min(hi, Math.max(lo, v));
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function hexToRgb(hex: string): RGB {
  const n = hex.replace("#", "");
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  return { canvas, ctx };
}

function toTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  repeat: [number, number] = [1, 1],
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function pixelsToCanvas(width: number, height: number, pixels: Uint8ClampedArray): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(width, height);
  const image = ctx.createImageData(width, height);
  image.data.set(pixels);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function heightToNormal(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const pixels = new Uint8ClampedArray(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = at(x + 1, y) - at(x - 1, y);
      const dy = at(x, y + 1) - at(x, y - 1);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * size + x) * 4;
      pixels[i] = ((nx / len) * 0.5 + 0.5) * 255;
      pixels[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      pixels[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      pixels[i + 3] = 255;
    }
  }
  return pixelsToCanvas(size, size, pixels);
}

export type SurfaceMaps = {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
};

export type WoodKind = "oak" | "walnut";

const WOOD: Record<
  WoodKind,
  { light: RGB; mid: RGB; dark: RGB; pore: RGB; knot: RGB; plankCount: number; seed: number }
> = {
  oak: {
    light: hexToRgb("#e0bc84"),
    mid: hexToRgb("#c08a4e"),
    dark: hexToRgb("#7a4c24"),
    pore: hexToRgb("#4a2c16"),
    knot: hexToRgb("#5a3418"),
    plankCount: 3,
    seed: 17,
  },
  walnut: {
    light: hexToRgb("#8f5a34"),
    mid: hexToRgb("#5c341c"),
    dark: hexToRgb("#2a160e"),
    pore: hexToRgb("#160c08"),
    knot: hexToRgb("#22120c"),
    plankCount: 2,
    seed: 41,
  },
};

export function woodMaps(kind: WoodKind): SurfaceMaps {
  const spec = WOOD[kind];
  const size = 1024;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const rand = mulberry32(spec.seed);
  const knots = Array.from({ length: 4 }, () => ({
    x: rand() * size,
    y: rand() * size,
    r: 14 + rand() * 18,
  }));

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const plank = Math.floor(u * spec.plankCount);
      const plankU = (u * spec.plankCount) % 1;
      const plankTone = 0.92 + hash2(plank, 2, spec.seed) * 0.14;
      const warp = fbm(u * 1.4 + plank, v * 0.7, spec.seed, 3) * 0.4;
      const grainCoord = (u * spec.plankCount + warp) * 5.2 + plank * 1.3;
      const ring = Math.sin(grainCoord * Math.PI * 2);
      const latewood = Math.pow(clamp(ring * 0.5 + 0.5), 2.1);
      const fiber = fbm(u * 8 + plank, v * 54, spec.seed + 9, 3);
      const poreLine = Math.abs(Math.sin((v * 86 + plank * 9) * Math.PI));
      const pore = poreLine > 0.985 && fiber > 0.45 ? 1 : 0;

      let color = mixRgb(spec.light, spec.mid, 0.28 + latewood * 0.55 + fiber * 0.08);
      color = mixRgb(color, spec.dark, latewood * 0.42);
      color = [color[0] * plankTone, color[1] * plankTone, color[2] * plankTone];
      if (pore) color = mixRgb(color, spec.pore, 0.45);

      let h = 0.55 + latewood * 0.08 + fiber * 0.04 - pore * 0.08;
      let roughness = 0.48 + latewood * 0.16 + fiber * 0.08;
      let ao = 1;

      for (const knot of knots) {
        const dx = (x - knot.x) / knot.r;
        const dy = (y - knot.y) / (knot.r * 0.7);
        const d = Math.hypot(dx, dy);
        if (d < 1.6) {
          const t = clamp(1 - d / 1.6);
          color = mixRgb(color, spec.knot, t * 0.55);
          h -= t * 0.08;
          roughness += t * 0.08;
          ao -= t * 0.12;
        }
      }

      const seam = Math.min(plankU, 1 - plankU);
      if (seam < 0.008) {
        const t = 1 - seam / 0.008;
        color = mixRgb(color, spec.pore, t * 0.8);
        h -= t * 0.22;
        roughness = lerp(roughness, 0.8, t);
        ao -= t * 0.25;
      }

      const wear = fbm(u * 3.2, v * 3.2, spec.seed + 33, 3);
      if (wear > 0.66) {
        color = mixRgb(color, spec.light, (wear - 0.66) * 0.4);
        roughness -= (wear - 0.66) * 0.12;
      }

      color = [color[0] * ao, color[1] * ao, color[2] * ao];
      const i = (y * size + x) * 4;
      albedo[i] = clamp(color[0], 0, 255);
      albedo[i + 1] = clamp(color[1], 0, 255);
      albedo[i + 2] = clamp(color[2], 0, 255);
      albedo[i + 3] = 255;
      const rv = clamp(roughness) * 255;
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      rough[i + 3] = 255;
      height[y * size + x] = h;
    }
  }

  return {
    map: toTexture(pixelsToCanvas(size, size, albedo), THREE.SRGBColorSpace),
    roughnessMap: toTexture(pixelsToCanvas(size, size, rough), THREE.NoColorSpace),
    normalMap: toTexture(heightToNormal(height, size, 2.4), THREE.NoColorSpace),
  };
}

export function shellMaps(): SurfaceMaps {
  const size = 1024;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const bands = 9;
  const light = hexToRgb("#cfc3a6");
  const mid = hexToRgb("#8d8068");
  const dark = hexToRgb("#3c342c");
  const seam = hexToRgb("#2a221c");
  const wear = hexToRgb("#e4d8bc");
  const skin = hexToRgb("#c48474");

  const hexDist = (px: number, py: number, scale: number) => {
    const q = ((Math.sqrt(3) / 3) * px - (1 / 3) * py) / scale;
    const r = ((2 / 3) * py) / scale;
    const x = q;
    const z = r;
    const y = -x - z;
    let rx = Math.round(x);
    let ry = Math.round(y);
    let rz = Math.round(z);
    const dx = Math.abs(rx - x);
    const dy = Math.abs(ry - y);
    const dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    const cx = scale * Math.sqrt(3) * (rx + rz / 2);
    const cy = scale * (3 / 2) * rz;
    return { d: Math.hypot(px - cx, py - cy) / scale, id: rx * 13 + rz * 7 };
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const bandF = v * bands;
      const band = Math.floor(bandF);
      const local = bandF - band;
      const overlap = local < 0.16 ? local / 0.16 : 1;
      const hex = hexDist(x + (band % 2) * 14, y, 26);
      const plate = clamp(1 - hex.d * 1.02);
      const edge = clamp((hex.d - 0.74) / 0.2);
      const n = fbm(u * 14, v * 14, 11, 3);
      const speck = fbm(u * 32, v * 32, 23, 2);
      const bandShade = 0.5 + 0.5 * Math.sin(local * Math.PI);

      let color = mixRgb(mid, light, 0.28 + plate * 0.28 + n * 0.12 + bandShade * 0.18);
      color = mixRgb(color, dark, (1 - plate) * 0.12 + (1 - bandShade) * 0.16);
      color = mixRgb(color, wear, Math.pow(plate, 3) * 0.16 + bandShade * 0.08);
      if (speck > 0.76) color = mixRgb(color, dark, (speck - 0.76) * 0.3);

      let h = 0.5 + plate * 0.12 + bandShade * 0.16 + n * 0.03;
      let roughness = 0.28 + (1 - plate) * 0.12 + (1 - bandShade) * 0.1;

      if (edge > 0) {
        color = mixRgb(color, seam, edge * 0.28);
        h -= edge * 0.08;
        roughness += edge * 0.08;
      }

      if (local < 0.14 || local > 0.9) {
        const t = local < 0.14 ? 1 - local / 0.14 : (local - 0.9) / 0.1;
        color = mixRgb(color, dark, t * 0.55);
        color = mixRgb(color, skin, t * 0.22);
        h -= t * 0.28;
        roughness = lerp(roughness, 0.6, t);
      } else {
        h += (1 - overlap) * 0.04;
      }

      const dirt = fbm(u * 7, v * 7, 51, 3);
      if (dirt > 0.7) {
        color = mixRgb(color, dark, (dirt - 0.7) * 0.3);
        roughness += 0.04;
      }

      const i = (y * size + x) * 4;
      albedo[i] = color[0];
      albedo[i + 1] = color[1];
      albedo[i + 2] = color[2];
      albedo[i + 3] = 255;
      const rv = clamp(roughness) * 255;
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      rough[i + 3] = 255;
      height[y * size + x] = h;
    }
  }

  return {
    map: toTexture(pixelsToCanvas(size, size, albedo), THREE.SRGBColorSpace, [1, 1]),
    roughnessMap: toTexture(pixelsToCanvas(size, size, rough), THREE.NoColorSpace, [1, 1]),
    normalMap: toTexture(heightToNormal(height, size, 3.1), THREE.NoColorSpace, [1, 1]),
  };
}

export function tableMaps(): SurfaceMaps {
  const size = 1024;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const light = hexToRgb("#8a5a34");
  const mid = hexToRgb("#5c3820");
  const dark = hexToRgb("#2c1a10");

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbm(u * 1.5, v * 0.8, 19, 3) * 0.35;
      const ring = Math.sin((u * 6.4 + warp) * Math.PI * 2);
      const latewood = Math.pow(clamp(ring * 0.5 + 0.5), 2.2);
      const fiber = fbm(u * 7, v * 48, 27, 3);
      let color = mixRgb(light, mid, 0.42 + latewood * 0.22);
      color = mixRgb(color, dark, latewood * 0.12 + fiber * 0.05);
      const h = 0.52 + latewood * 0.06 + fiber * 0.03;
      const roughness = 0.28 + latewood * 0.1 + fiber * 0.05;
      const i = (y * size + x) * 4;
      albedo[i] = color[0];
      albedo[i + 1] = color[1];
      albedo[i + 2] = color[2];
      albedo[i + 3] = 255;
      const rv = clamp(roughness) * 255;
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      rough[i + 3] = 255;
      height[y * size + x] = h;
    }
  }

  return {
    map: toTexture(pixelsToCanvas(size, size, albedo), THREE.SRGBColorSpace),
    roughnessMap: toTexture(pixelsToCanvas(size, size, rough), THREE.NoColorSpace),
    normalMap: toTexture(heightToNormal(height, size, 1.8), THREE.NoColorSpace),
  };
}

export function groundMaps(): SurfaceMaps {
  const size = 1024;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const soil = hexToRgb("#4e3c28");
  const dry = hexToRgb("#6f6238");
  const moss = hexToRgb("#3f542c");
  const grass = hexToRgb("#5d7034");
  const stoneC = hexToRgb("#8a8478");

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, 3, 5);
      const blades = fbm(u * 42, v * 42, 8, 3);
      const clump = fbm(u * 16, v * 16, 14, 4);
      let color = mixRgb(soil, dry, n);
      if (clump > 0.48) color = mixRgb(color, moss, (clump - 0.48) * 1.4);
      if (blades > 0.55) color = mixRgb(color, grass, (blades - 0.55) * 1.1);
      const pebble = hash2(Math.floor(x / 3), Math.floor(y / 3), 90);
      let h = 0.4 + n * 0.25 + blades * 0.12;
      let roughness = 0.88 - blades * 0.08;
      if (pebble > 0.965) {
        color = mixRgb(color, stoneC, 0.7);
        h += 0.2;
        roughness = 0.7;
      }
      const i = (y * size + x) * 4;
      albedo[i] = color[0];
      albedo[i + 1] = color[1];
      albedo[i + 2] = color[2];
      albedo[i + 3] = 255;
      const rv = clamp(roughness) * 255;
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      rough[i + 3] = 255;
      height[y * size + x] = h;
    }
  }

  const repeat: [number, number] = [36, 36];
  return {
    map: toTexture(pixelsToCanvas(size, size, albedo), THREE.SRGBColorSpace, repeat),
    roughnessMap: toTexture(pixelsToCanvas(size, size, rough), THREE.NoColorSpace, repeat),
    normalMap: toTexture(heightToNormal(height, size, 3.4), THREE.NoColorSpace, repeat),
  };
}

export function metalMaps(kind: "steel" | "brass"): SurfaceMaps {
  const size = 512;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const base = kind === "steel" ? hexToRgb("#b7bec6") : hexToRgb("#d4b06a");
  const dark = kind === "steel" ? hexToRgb("#6d737a") : hexToRgb("#8a6230");
  const seed = kind === "steel" ? 61 : 77;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const brush = fbm(u * 4, v * 80, seed, 3);
      const scratch = Math.abs(fbm(u * 2.2, v * 120, seed + 4, 2) - 0.5);
      const patina = fbm(u * 7, v * 7, seed + 12, 4);
      let color = mixRgb(base, dark, brush * 0.35);
      if (kind === "brass" && patina > 0.62) color = mixRgb(color, hexToRgb("#6d7a48"), (patina - 0.62) * 0.45);
      if (scratch > 0.42) color = mixRgb(color, base, 0.25);
      const h = 0.5 + brush * 0.08 - scratch * 0.12;
      const roughness = kind === "steel" ? 0.22 + brush * 0.18 + scratch * 0.2 : 0.18 + brush * 0.16 + patina * 0.12;
      const i = (y * size + x) * 4;
      albedo[i] = color[0];
      albedo[i + 1] = color[1];
      albedo[i + 2] = color[2];
      albedo[i + 3] = 255;
      const rv = clamp(roughness) * 255;
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      rough[i + 3] = 255;
      height[y * size + x] = h;
    }
  }

  return {
    map: toTexture(pixelsToCanvas(size, size, albedo), THREE.SRGBColorSpace),
    roughnessMap: toTexture(pixelsToCanvas(size, size, rough), THREE.NoColorSpace),
    normalMap: toTexture(heightToNormal(height, size, 2.2), THREE.NoColorSpace),
  };
}

export function stoneMaps(): SurfaceMaps {
  const size = 512;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const rough = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const light = hexToRgb("#b0a89a");
  const dark = hexToRgb("#5e584e");

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 10, v * 10, 5, 5);
      const crack = Math.abs(fbm(u * 6, v * 6, 18, 3) - 0.5);
      let color = mixRgb(dark, light, n);
      let h = 0.45 + n * 0.3;
      let roughness = 0.78 + n * 0.12;
      if (crack < 0.04) {
        color = mixRgb(color, dark, 0.6);
        h -= 0.18;
      }
      const i = (y * size + x) * 4;
      albedo[i] = color[0];
      albedo[i + 1] = color[1];
      albedo[i + 2] = color[2];
      albedo[i + 3] = 255;
      const rv = clamp(roughness) * 255;
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      rough[i + 3] = 255;
      height[y * size + x] = h;
    }
  }

  return {
    map: toTexture(pixelsToCanvas(size, size, albedo), THREE.SRGBColorSpace),
    roughnessMap: toTexture(pixelsToCanvas(size, size, rough), THREE.NoColorSpace),
    normalMap: toTexture(heightToNormal(height, size, 4), THREE.NoColorSpace),
  };
}

export function createRoomTexture(sunDir: THREE.Vector3): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const { canvas, ctx } = makeCanvas(width, height);
  const image = ctx.createImageData(width, height);
  const data = image.data;
  const sun = sunDir.clone().normalize();
  const dir = new THREE.Vector3();

  for (let y = 0; y < height; y++) {
    const v = 1 - y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const theta = (u - 0.5) * Math.PI * 2;
      const phi = (v - 0.5) * Math.PI;
      const cy = Math.cos(phi);
      dir.set(Math.cos(theta) * cy, Math.sin(phi), Math.sin(theta) * cy);
      const elev = dir.y;
      let r = 168;
      let g = 150;
      let b = 128;
      if (elev > 0.15) {
        const t = clamp((elev - 0.15) / 0.7);
        r = lerp(186, 214, t);
        g = lerp(168, 198, t);
        b = lerp(142, 172, t);
      } else if (elev < -0.05) {
        const t = clamp((-elev - 0.05) / 0.6);
        r = lerp(120, 78, t);
        g = lerp(96, 58, t);
        b = lerp(72, 42, t);
      }
      const windowBand = Math.exp(-Math.pow((dir.x - 0.55) * 2.4, 2) - Math.pow((elev - 0.28) * 3.2, 2));
      r += windowBand * 70;
      g += windowBand * 58;
      b += windowBand * 36;
      const sunDot = Math.max(0, dir.dot(sun));
      r += Math.pow(sunDot, 24) * 40;
      g += Math.pow(sunDot, 24) * 28;
      b += Math.pow(sunDot, 24) * 12;
      const i = (y * width + x) * 4;
      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createSkyTexture(sunDir: THREE.Vector3): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const { canvas, ctx } = makeCanvas(width, height);
  const image = ctx.createImageData(width, height);
  const data = image.data;
  const sun = sunDir.clone().normalize();

  const dirFromUv = (u: number, v: number, out: THREE.Vector3) => {
    const theta = (u - 0.5) * Math.PI * 2;
    const phi = (v - 0.5) * Math.PI;
    const cy = Math.cos(phi);
    out.set(Math.cos(theta) * cy, Math.sin(phi), Math.sin(theta) * cy);
  };

  const dir = new THREE.Vector3();
  for (let y = 0; y < height; y++) {
    const v = 1 - y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      dirFromUv(u, v, dir);
      const elev = dir.y;
      const horizon = Math.exp(-Math.abs(elev) * 7.5);
      const zenith = clamp(elev);
      let r = lerp(154, 28, zenith);
      let g = lerp(188, 98, zenith);
      let b = lerp(206, 188, zenith);
      r = lerp(r, 226, horizon * 0.28);
      g = lerp(g, 206, horizon * 0.18);
      b = lerp(b, 168, horizon * 0.12);
      if (elev < 0) {
        const t = clamp(-elev * 2.2);
        r = lerp(r, 92, t);
        g = lerp(g, 96, t);
        b = lerp(b, 78, t);
      }

      const cloud = fbm(u * 8 + elev * 1.4, v * 5.5, 4, 5);
      const cloudMask = clamp((cloud - 0.58) * 2.6) * clamp(elev * 2.1);
      r = lerp(r, 232, cloudMask * 0.38);
      g = lerp(g, 236, cloudMask * 0.38);
      b = lerp(b, 240, cloudMask * 0.34);

      const sunDot = Math.max(0, dir.dot(sun));
      const glow = Math.pow(sunDot, 18);
      const disc = Math.pow(sunDot, 900);
      r += glow * 70 + disc * 80;
      g += glow * 48 + disc * 70;
      b += glow * 18 + disc * 40;

      const i = (y * width + x) * 4;
      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
