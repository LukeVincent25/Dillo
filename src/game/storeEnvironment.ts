import * as THREE from "three";
import type { MaterialKit } from "./materials";
import type { LevelDefinition } from "./types";

export type StoreEnvironment = {
  group: THREE.Group;
  fogColor: number;
  background: number;
  dispose: () => void;
};

type ShopMaps = {
  floor: THREE.CanvasTexture;
  wall: THREE.CanvasTexture;
  ceiling: THREE.CanvasTexture;
  marquee: THREE.CanvasTexture;
  storefront: THREE.CanvasTexture;
};

const FOG = 0xc4a078;
const PRODUCT_COLORS = [0xc45c3e, 0xd4a04a, 0x3f6f62, 0x3d5578, 0xb85a78, 0x6b8f4e, 0xc9c2b2, 0x8a4a32];

export function buildStoreEnvironment(level: LevelDefinition, materials: MaterialKit): StoreEnvironment {
  const group = new THREE.Group();
  group.name = "store-environment";

  const tray = machineBounds(level);
  const maps = createShopMaps();
  const owned: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const textures = Object.values(maps);

  const track = <T extends THREE.Material>(material: T): T => {
    owned.push(material);
    return material;
  };

  const wood = materials.table;
  const walnut = materials.tray;
  const brass = materials.goal;
  const oak = materials.get("oak");
  const shelfWood = oak;

  const plaster = track(
    new THREE.MeshStandardMaterial({
      map: maps.wall,
      color: 0xf0dcc0,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: maps.floor,
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.04,
    }),
  );
  const ceilingMat = track(
    new THREE.MeshStandardMaterial({
      map: maps.ceiling,
      color: 0xf3e6d2,
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  const runnerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6a2e28,
      roughness: 0.9,
      metalness: 0,
    }),
  );
  const glass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd7e4ea,
      metalness: 0.02,
      roughness: 0.08,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.1,
    }),
  );
  const lampGlow = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe2b0,
      emissive: 0xffc878,
      emissiveIntensity: 1.35,
      roughness: 0.4,
      metalness: 0,
    }),
  );
  const shadeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3a2a1c,
      roughness: 0.55,
      metalness: 0.2,
    }),
  );
  const marqueeMat = track(
    new THREE.MeshStandardMaterial({
      map: maps.marquee,
      emissive: 0xffc56a,
      emissiveMap: maps.marquee,
      emissiveIntensity: 0.85,
      roughness: 0.45,
      metalness: 0.08,
    }),
  );
  const storefrontMat = track(
    new THREE.MeshStandardMaterial({
      map: maps.storefront,
      emissive: 0xffd8a0,
      emissiveMap: maps.storefront,
      emissiveIntensity: 0.28,
      roughness: 0.55,
      metalness: 0.05,
    }),
  );
  const productMats = PRODUCT_COLORS.map((color) =>
    track(new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.04 })),
  );
  const cabinetOuterX = Math.max(Math.abs(tray.minX), Math.abs(tray.maxX)) + 0.55;
  const cabinetMinX = tray.minX - 0.55;
  const cabinetMaxX = tray.maxX + 0.55;
  const cabinetMinZ = tray.minZ - 0.42;
  const cabinetMaxZ = tray.maxZ + 0.72;
  const cabinetW = cabinetMaxX - cabinetMinX;
  const cabinetD = cabinetMaxZ - cabinetMinZ;
  const cabinetCX = (cabinetMinX + cabinetMaxX) / 2;
  const cabinetCZ = (cabinetMinZ + cabinetMaxZ) / 2;

  const legH = 0.78;
  const floorY = tray.rimTop - 1.16;
  const ceilingY = 42;
  const shopHalfW = Math.max(7.1, cabinetOuterX + 4.2);
  const shopMinZ = tray.minZ - 18;
  const shopMaxZ = tray.maxZ + 14;
  const shopD = shopMaxZ - shopMinZ;
  const shopCZ = (shopMinZ + shopMaxZ) / 2;
  const wallH = ceilingY - floorY;
  const leftW = shopHalfW + cabinetMinX;
  const rightW = shopHalfW - cabinetMaxX;
  const nearD = shopMaxZ - cabinetMaxZ;
  const farD = cabinetMinZ - shopMinZ;

  addBox(group, geos, floorMat, [Math.max(1.2, leftW), 0.12, shopD + 4], [(-shopHalfW + cabinetMinX) / 2, floorY - 0.06, shopCZ], true);
  addBox(group, geos, floorMat, [Math.max(1.2, rightW), 0.12, shopD + 4], [(shopHalfW + cabinetMaxX) / 2, floorY - 0.06, shopCZ], true);
  addBox(group, geos, floorMat, [cabinetW + 0.2, 0.12, Math.max(1.2, nearD + 2)], [cabinetCX, floorY - 0.06, cabinetMaxZ + nearD / 2 + 1], true);
  addBox(group, geos, floorMat, [cabinetW + 0.2, 0.12, Math.max(1.2, farD + 2)], [cabinetCX, floorY - 0.06, cabinetMinZ - farD / 2 - 1], true);
  addBox(group, geos, runnerMat, [Math.max(1.1, leftW * 0.42), 0.02, cabinetD + 2.4], [cabinetMinX - leftW * 0.28, floorY + 0.015, cabinetCZ], false);
  addBox(group, geos, runnerMat, [Math.max(1.1, rightW * 0.42), 0.02, cabinetD + 2.4], [cabinetMaxX + rightW * 0.28, floorY + 0.015, cabinetCZ], false);

  addBox(group, geos, ceilingMat, [shopHalfW * 2, 0.1, shopD], [0, ceilingY, shopCZ], false);
  addBox(group, geos, plaster, [0.18, wallH, shopD], [-shopHalfW, floorY + wallH / 2, shopCZ], true);
  addBox(group, geos, plaster, [0.18, wallH, shopD], [shopHalfW, floorY + wallH / 2, shopCZ], true);
  addBox(group, geos, plaster, [shopHalfW * 2, wallH, 0.18], [0, floorY + wallH / 2, shopMinZ], true);
  addBox(group, geos, plaster, [shopHalfW * 2, wallH * 0.42, 0.16], [0, floorY + wallH * 0.79, shopMaxZ], false);

  const storefront = new THREE.Mesh(new THREE.PlaneGeometry(shopHalfW * 1.55, 4.6), storefrontMat);
  geos.push(storefront.geometry);
  storefront.position.set(0, Math.max(tray.rimTop + 3.4, 4.2), shopMinZ + 0.12);
  group.add(storefront);

  addCabinet(group, geos, {
    wood,
    walnut,
    brass,
    oak,
    glass,
    lampGlow,
    marqueeMat,
    tray,
    cabinetMinX,
    cabinetMaxX,
    cabinetMinZ,
    cabinetMaxZ,
    cabinetW,
    cabinetD,
    cabinetCX,
    cabinetCZ,
    floorY,
    legH,
  });

  addAisleShelves(group, geos, shelfWood, productMats, {
    floorY,
    ceilingY,
    shopHalfW,
    zStart: tray.maxZ + 1.5,
    zEnd: tray.minZ - 8,
  });

  addCeilingLights(group, geos, lampGlow, shadeMat, brass, {
    ceilingY,
    zStart: tray.maxZ + 4,
    zEnd: tray.minZ - 10,
  });

  addNeighborMachine(group, geos, walnut, oak, brass, lampGlow, {
    x: -(cabinetOuterX + 3.5),
    z: tray.maxZ - 6,
    floorY,
  });
  addNeighborMachine(group, geos, walnut, oak, brass, lampGlow, {
    x: cabinetOuterX + 3.6,
    z: tray.maxZ - 11,
    floorY,
  });

  const warmFill = new THREE.PointLight(0xffd2a0, 18, 42, 1.6);
  warmFill.position.set(0, tray.rimTop + 5.4, tray.maxZ + 1.2);
  group.add(warmFill);
  const aisleGlow = new THREE.PointLight(0xffc888, 14, 56, 1.7);
  aisleGlow.position.set(0, 8.4, tray.minZ * 0.28);
  group.add(aisleGlow);
  const windowGlow = new THREE.PointLight(0xffe0b4, 16, 38, 1.5);
  windowGlow.position.set(0, 5.2, shopMinZ + 2.4);
  group.add(windowGlow);

  return {
    group,
    fogColor: FOG,
    background: 0xb08968,
    dispose: () => {
      for (const geo of geos) geo.dispose();
      for (const material of owned) material.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}

function machineBounds(level: LevelDefinition): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  rimTop: number;
  bottom: number;
} {
  if (level.tray) {
    const tray = level.tray;
    return {
      minX: tray.minX - tray.thickness,
      maxX: tray.maxX + tray.thickness,
      minZ: tray.minZ - tray.thickness,
      maxZ: tray.maxZ + tray.thickness,
      floorY: tray.floorY,
      rimTop: tray.floorY + tray.rimHeight,
      bottom: tray.floorY - tray.thickness,
    };
  }
  return {
    minX: -2.6,
    maxX: 2.6,
    minZ: level.goal.position[2] - 4,
    maxZ: level.spawn[2] + 2.4,
    floorY: -1.4,
    rimTop: 0.34,
    bottom: -1.7,
  };
}

function addCabinet(
  group: THREE.Group,
  geos: THREE.BufferGeometry[],
  spec: {
    wood: THREE.Material;
    walnut: THREE.Material;
    brass: THREE.Material;
    oak: THREE.Material;
    glass: THREE.Material;
    lampGlow: THREE.Material;
    marqueeMat: THREE.Material;
    tray: ReturnType<typeof machineBounds>;
    cabinetMinX: number;
    cabinetMaxX: number;
    cabinetMinZ: number;
    cabinetMaxZ: number;
    cabinetW: number;
    cabinetD: number;
    cabinetCX: number;
    cabinetCZ: number;
    floorY: number;
    legH: number;
  },
): void {
  const { tray } = spec;
  const bodyH = Math.max(0.42, tray.rimTop - spec.floorY - spec.legH);

  const skirtH = Math.max(0.42, tray.rimTop - spec.floorY);
  const skirtY = spec.floorY + skirtH / 2;
  const wallT = 0.16;
  addBox(
    group,
    geos,
    spec.walnut,
    [wallT, skirtH, spec.cabinetD],
    [spec.cabinetMinX + wallT / 2, skirtY, spec.cabinetCZ],
    true,
  );
  addBox(
    group,
    geos,
    spec.walnut,
    [wallT, skirtH, spec.cabinetD],
    [spec.cabinetMaxX - wallT / 2, skirtY, spec.cabinetCZ],
    true,
  );
  addBox(
    group,
    geos,
    spec.walnut,
    [spec.cabinetW, skirtH, wallT],
    [spec.cabinetCX, skirtY, spec.cabinetMinZ + wallT / 2],
    true,
  );
  addBox(
    group,
    geos,
    spec.walnut,
    [spec.cabinetW, skirtH, wallT],
    [spec.cabinetCX, skirtY, spec.cabinetMaxZ - wallT / 2],
    true,
  );

  const bezelY = tray.rimTop + 0.07;
  const bezelH = 0.12;
  const bezelW = 0.22;
  addBox(group, geos, spec.oak, [spec.cabinetW + 0.08, bezelH, bezelW], [spec.cabinetCX, bezelY, spec.cabinetMaxZ - 0.02], true);
  addBox(group, geos, spec.oak, [spec.cabinetW + 0.08, bezelH, bezelW], [spec.cabinetCX, bezelY, spec.cabinetMinZ + 0.02], true);
  addBox(group, geos, spec.oak, [bezelW, bezelH, spec.cabinetD], [spec.cabinetMinX + 0.02, bezelY, spec.cabinetCZ], true);
  addBox(group, geos, spec.oak, [bezelW, bezelH, spec.cabinetD], [spec.cabinetMaxX - 0.02, bezelY, spec.cabinetCZ], true);

  const glassY = tray.rimTop + 0.16;
  addBox(group, geos, spec.glass, [spec.cabinetW - 0.28, 0.03, 0.08], [spec.cabinetCX, glassY, spec.cabinetMaxZ - 0.08], false);
  addBox(group, geos, spec.glass, [spec.cabinetW - 0.28, 0.03, 0.08], [spec.cabinetCX, glassY, spec.cabinetMinZ + 0.08], false);
  addBox(group, geos, spec.glass, [0.08, 0.03, spec.cabinetD - 0.28], [spec.cabinetMinX + 0.08, glassY, spec.cabinetCZ], false);
  addBox(group, geos, spec.glass, [0.08, 0.03, spec.cabinetD - 0.28], [spec.cabinetMaxX - 0.08, glassY, spec.cabinetCZ], false);

  addBox(
    group,
    geos,
    spec.brass,
    [Math.min(2.4, spec.cabinetW * 0.42), 0.08, 0.1],
    [spec.cabinetCX, tray.rimTop + 0.02, spec.cabinetMaxZ + 0.08],
    true,
  );

  const doorY = spec.floorY + spec.legH + bodyH * 0.48;
  addBox(group, geos, spec.wood, [1.15, 0.72, 0.06], [spec.cabinetCX, doorY, spec.cabinetMaxZ + 0.02], true);
  addBox(group, geos, spec.brass, [0.18, 0.18, 0.05], [spec.cabinetCX + 0.38, doorY + 0.08, spec.cabinetMaxZ + 0.06], true);
  addBox(group, geos, spec.brass, [0.42, 0.06, 0.05], [spec.cabinetCX - 0.18, doorY - 0.16, spec.cabinetMaxZ + 0.06], true);

  const legInsetX = spec.cabinetW / 2 - 0.08;
  const legInsetZ = spec.cabinetD / 2 - 0.22;
  const legY = spec.floorY + spec.legH / 2;
  const legSpots: Array<[number, number]> = [
    [spec.cabinetCX - legInsetX, spec.cabinetCZ - legInsetZ],
    [spec.cabinetCX + legInsetX, spec.cabinetCZ - legInsetZ],
    [spec.cabinetMinX - 0.12, spec.cabinetMaxZ - 0.12],
    [spec.cabinetMaxX + 0.12, spec.cabinetMaxZ - 0.12],
  ];
  const extraLegs = Math.max(0, Math.floor(spec.cabinetD / 28) - 1);
  for (let i = 1; i <= extraLegs; i++) {
    const z = spec.cabinetMinZ + (spec.cabinetD * i) / (extraLegs + 1);
    legSpots.push([spec.cabinetCX - legInsetX, z], [spec.cabinetCX + legInsetX, z]);
  }
  for (const [x, z] of legSpots) {
    addBox(group, geos, spec.wood, [0.22, spec.legH, 0.22], [x, legY, z], true);
    addBox(group, geos, spec.brass, [0.28, 0.06, 0.28], [x, spec.floorY + 0.04, z], true);
  }

  const backH = 2.35;
  const backY = tray.rimTop + backH / 2 + 0.04;
  addBox(group, geos, spec.walnut, [spec.cabinetW + 0.1, backH, 0.28], [spec.cabinetCX, backY, spec.cabinetMinZ - 0.2], true);
  addBox(
    group,
    geos,
    spec.marqueeMat,
    [spec.cabinetW - 0.28, 1.15, 0.06],
    [spec.cabinetCX, tray.rimTop + 1.45, spec.cabinetMinZ - 0.04],
    false,
  );
  addBox(
    group,
    geos,
    spec.lampGlow,
    [spec.cabinetW - 0.4, 0.08, 0.05],
    [spec.cabinetCX, tray.rimTop + 2.18, spec.cabinetMinZ - 0.03],
    false,
  );
}

function addAisleShelves(
  group: THREE.Group,
  geos: THREE.BufferGeometry[],
  wood: THREE.Material,
  products: THREE.Material[],
  spec: { floorY: number; ceilingY: number; shopHalfW: number; zStart: number; zEnd: number },
): void {
  const unitD = 2.6;
  const gap = 2.1;
  const step = unitD + gap;
  const shelfH = 3.45;
  const depth = 1.05;
  const count = Math.max(1, Math.floor((spec.zStart - spec.zEnd) / step));
  const boardGeo = new THREE.BoxGeometry(depth, 0.1, unitD);
  const uprightGeo = new THREE.BoxGeometry(0.12, shelfH, 0.12);
  const backGeo = new THREE.BoxGeometry(0.07, shelfH, unitD);
  const capGeo = new THREE.BoxGeometry(depth + 0.08, 0.12, unitD + 0.08);
  const productGeo = new THREE.BoxGeometry(0.5, 0.58, 0.42);
  geos.push(capGeo);
  geos.push(boardGeo, uprightGeo, backGeo, productGeo);

  for (const side of [-1, 1] as const) {
    const x = side * (spec.shopHalfW - 0.62);
    const boards = new THREE.InstancedMesh(boardGeo, wood, count * 4);
    const uprights = new THREE.InstancedMesh(uprightGeo, wood, count * 4);
    const backs = new THREE.InstancedMesh(backGeo, wood, count);
    const caps = new THREE.InstancedMesh(capGeo, wood, count);
    const goods = products.map((material) => new THREE.InstancedMesh(productGeo, material, count * 6));
    const dummy = new THREE.Object3D();
    const tallies = products.map(() => 0);

    boards.castShadow = false;
    boards.receiveShadow = true;
    uprights.receiveShadow = true;
    backs.receiveShadow = true;

    for (let i = 0; i < count; i++) {
      const z = spec.zStart - i * step - unitD / 2;
      dummy.position.set(x, spec.floorY + shelfH / 2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      backs.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x - side * 0.04, spec.floorY + shelfH + 0.04, z);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);

      for (let corner = 0; corner < 4; corner++) {
        const ox = side * (corner < 2 ? -depth / 2 + 0.04 : depth / 2 - 0.04);
        const oz = corner % 2 === 0 ? -unitD / 2 + 0.06 : unitD / 2 - 0.06;
        dummy.position.set(x + ox, spec.floorY + shelfH / 2, z + oz);
        dummy.updateMatrix();
        uprights.setMatrixAt(i * 4 + corner, dummy.matrix);
      }

      for (let shelf = 0; shelf < 4; shelf++) {
        const y = spec.floorY + 0.38 + shelf * 0.74;
        dummy.position.set(x - side * 0.04, y, z);
        dummy.updateMatrix();
        boards.setMatrixAt(i * 4 + shelf, dummy.matrix);

        if ((i + shelf) % 5 === 0) continue;
        for (let slot = 0; slot < 2; slot++) {
          if ((i + shelf + slot) % 3 === 0) continue;
          const matIndex = (i + shelf + slot + (side > 0 ? 3 : 0)) % products.length;
          const mesh = goods[matIndex];
          const idx = tallies[matIndex];
          if (idx >= mesh.count) continue;
          dummy.position.set(x - side * 0.2, y + 0.3, z - 0.62 + slot * 1.2);
          dummy.rotation.y = side * 0.12;
          dummy.scale.set(1, 0.85 + ((i + slot) % 3) * 0.12, 1);
          dummy.updateMatrix();
          mesh.setMatrixAt(idx, dummy.matrix);
          dummy.scale.set(1, 1, 1);
          tallies[matIndex] += 1;
        }
      }
    }

    boards.instanceMatrix.needsUpdate = true;
    uprights.instanceMatrix.needsUpdate = true;
    backs.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    caps.receiveShadow = true;
    group.add(boards, uprights, backs, caps);
    goods.forEach((mesh, index) => {
      mesh.count = tallies[index];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      if (mesh.count > 0) group.add(mesh);
    });
  }
}

function addCeilingLights(
  group: THREE.Group,
  geos: THREE.BufferGeometry[],
  glow: THREE.Material,
  shade: THREE.Material,
  brass: THREE.Material,
  spec: { ceilingY: number; zStart: number; zEnd: number },
): void {
  const step = 8.5;
  const count = Math.max(2, Math.floor((spec.zStart - spec.zEnd) / step));
  const shadeGeo = new THREE.CylinderGeometry(0.42, 0.58, 0.32, 12);
  const bulbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const stemGeo = new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6);
  geos.push(shadeGeo, bulbGeo, stemGeo);
  const shades = new THREE.InstancedMesh(shadeGeo, shade, count * 2);
  const bulbs = new THREE.InstancedMesh(bulbGeo, glow, count * 2);
  const stems = new THREE.InstancedMesh(stemGeo, brass, count * 2);
  const dummy = new THREE.Object3D();
  const lampY = 5.35;
  const railY = 8.15;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const z = spec.zStart - i * step;
    for (const x of [-3.15, 3.15]) {
      dummy.position.set(x, (railY + lampY) / 2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, (railY - lampY) / 2.4, 1);
      dummy.updateMatrix();
      stems.setMatrixAt(n, dummy.matrix);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(x, lampY, z);
      dummy.updateMatrix();
      shades.setMatrixAt(n, dummy.matrix);
      dummy.position.set(x, lampY - 0.22, z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(n, dummy.matrix);
      n += 1;
    }
  }
  shades.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  stems.instanceMatrix.needsUpdate = true;
  group.add(shades, bulbs, stems);
}

function addNeighborMachine(
  group: THREE.Group,
  geos: THREE.BufferGeometry[],
  walnut: THREE.Material,
  oak: THREE.Material,
  brass: THREE.Material,
  glow: THREE.Material,
  spec: { x: number; z: number; floorY: number },
): void {
  const bodyH = 1.15;
  addBox(group, geos, walnut, [1.7, bodyH, 3.4], [spec.x, spec.floorY + 0.94 + bodyH / 2, spec.z], true);
  addBox(group, geos, oak, [1.82, 0.1, 3.52], [spec.x, spec.floorY + 0.94 + bodyH + 0.05, spec.z], true);
  addBox(group, geos, walnut, [1.7, 1.5, 0.22], [spec.x, spec.floorY + 0.94 + bodyH + 0.85, spec.z - 1.55], true);
  addBox(group, geos, glow, [1.35, 0.55, 0.05], [spec.x, spec.floorY + 0.94 + bodyH + 1.05, spec.z - 1.42], false);
  for (const [lx, lz] of [
    [-0.62, -1.35],
    [0.62, -1.35],
    [-0.62, 1.35],
    [0.62, 1.35],
  ] as Array<[number, number]>) {
    addBox(group, geos, oak, [0.14, 0.94, 0.14], [spec.x + lx, spec.floorY + 0.47, spec.z + lz], true);
    addBox(group, geos, brass, [0.16, 0.04, 0.16], [spec.x + lx, spec.floorY + 0.02, spec.z + lz], true);
  }
}

function addBox(
  group: THREE.Group,
  geos: THREE.BufferGeometry[],
  material: THREE.Material,
  size: [number, number, number],
  position: [number, number, number],
  shadows: boolean,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  geos.push(geometry);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function createShopMaps(): ShopMaps {
  return {
    floor: canvasTexture(drawFloor(), [18, 48]),
    wall: canvasTexture(drawWall(), [8, 4]),
    ceiling: canvasTexture(drawCeiling(), [10, 24]),
    marquee: canvasTexture(drawMarquee(), [1, 1], false),
    storefront: canvasTexture(drawStorefront(), [1, 1], false),
  };
}

function canvasTexture(canvas: HTMLCanvasElement, repeat: [number, number], wrap = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function drawFloor(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const tile = 32;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const warm = ((x + y) / tile) % 2 === 0;
      ctx.fillStyle = warm ? "#d2ae82" : "#9a7048";
      ctx.fillRect(x, y, tile, tile);
      ctx.fillStyle = "rgba(255, 230, 190, 0.08)";
      ctx.fillRect(x + 2, y + 2, tile - 4, 3);
    }
  }
  ctx.strokeStyle = "rgba(70, 42, 22, 0.28)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += tile) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  return canvas;
}

function drawWall(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#e6d0b0";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "rgba(160, 110, 70, 0.08)";
  for (let i = 0; i < 40; i++) {
    ctx.fillRect((i * 37) % 128, (i * 19) % 128, 18, 10);
  }
  ctx.fillStyle = "#c9a06a";
  ctx.fillRect(0, 108, 128, 20);
  return canvas;
}

function drawCeiling(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#efe2cc";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(150, 120, 80, 0.25)";
  ctx.strokeRect(4, 4, 120, 120);
  return canvas;
}

function drawMarquee(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const gradient = ctx.createLinearGradient(0, 0, 0, 192);
  gradient.addColorStop(0, "#3a2214");
  gradient.addColorStop(1, "#1c100a");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = "#f0c36a";
  ctx.font = "bold 78px Palatino, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("DILLO", 256, 92);
  ctx.fillStyle = "#e8b15a";
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.arc(24 + i * 31, 22, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(24 + i * 31, 170, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function drawStorefront(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#2a1c14";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#f2c98a";
  ctx.fillRect(28, 36, 200, 184);
  ctx.fillRect(284, 36, 200, 184);
  ctx.fillStyle = "#d9a45c";
  ctx.fillRect(28, 36, 200, 28);
  ctx.fillRect(284, 36, 200, 28);
  ctx.strokeStyle = "#6a4328";
  ctx.lineWidth = 10;
  ctx.strokeRect(28, 36, 200, 184);
  ctx.strokeRect(284, 36, 200, 184);
  ctx.beginPath();
  ctx.moveTo(128, 36);
  ctx.lineTo(128, 220);
  ctx.moveTo(384, 36);
  ctx.lineTo(384, 220);
  ctx.stroke();
  ctx.fillStyle = "#f6e2b8";
  ctx.font = "bold 28px Palatino, serif";
  ctx.textAlign = "center";
  ctx.fillText("SHOP", 256, 24);
  return canvas;
}
