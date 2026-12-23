import * as THREE from "three";
import type { MaterialKit } from "./materials";

/**
 * Rolled nine-banded armadillo.
 * Head-tail axis is +Z. Features are oversized so the animal still reads
 * when the chase camera sees a small ball inside the tray.
 */
export function createArmadillo(radius: number, materials: MaterialKit): THREE.Group {
  const group = new THREE.Group();
  group.name = "armadillo";

  const body = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.9, 48, 32), materials.shell);
  body.rotation.x = Math.PI / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  addShield(group, radius, materials.scute, 0.7, 0.38);
  addShield(group, radius, materials.scute, -0.66, 0.4);

  const bandCount = 9;
  for (let i = 0; i < bandCount; i++) {
    const t = (i + 0.5) / bandCount;
    const z = THREE.MathUtils.lerp(-radius * 0.5, radius * 0.52, t);
    const ringRadius = Math.sqrt(Math.max(0.0001, radius * radius - z * z));
    const ridge = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius * 1.01, radius * 0.07, 10, 48),
      i % 2 === 0 ? materials.scute : materials.shell,
    );
    ridge.position.z = z;
    ridge.castShadow = true;
    ridge.receiveShadow = true;
    group.add(ridge);

    const seamZ = THREE.MathUtils.lerp(-radius * 0.5, radius * 0.52, i / bandCount);
    const seamR = Math.sqrt(Math.max(0.0001, radius * radius * 0.9 * 0.9 - seamZ * seamZ));
    const seam = new THREE.Mesh(new THREE.TorusGeometry(Math.max(seamR, radius * 0.2), radius * 0.038, 8, 40), materials.seam);
    seam.position.z = seamZ;
    seam.castShadow = true;
    group.add(seam);
  }

  const head = new THREE.Group();
  head.name = "head";
  const skull = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.34, 16, 12), materials.scute);
  skull.scale.set(0.95, 0.72, 1.05);
  skull.position.set(0, -radius * 0.08, radius * 0.72);
  skull.castShadow = true;
  head.add(skull);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.2, 14, 12), materials.skin);
  snout.scale.set(0.7, 0.52, 1.85);
  snout.position.set(0, -radius * 0.18, radius * 1.05);
  snout.castShadow = true;
  head.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.07, 10, 8), materials.skin);
  nose.scale.set(0.95, 0.7, 0.85);
  nose.position.set(0, -radius * 0.18, radius * 1.34);
  head.add(nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.13, 12, 10), materials.skin);
    ear.scale.set(0.38, 1.7, 0.32);
    ear.position.set(side * radius * 0.34, radius * 0.22, radius * 0.82);
    ear.rotation.z = side * 0.28;
    ear.castShadow = true;
    head.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.045, 8, 6), materials.seam);
    eye.position.set(side * radius * 0.16, -radius * 0.02, radius * 0.98);
    head.add(eye);
  }
  group.add(head);

  const tail = new THREE.Group();
  tail.name = "tail";
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const ring = new THREE.Mesh(
      new THREE.SphereGeometry(radius * (0.11 - t * 0.05), 10, 8),
      i % 2 === 0 ? materials.scute : materials.seam,
    );
    ring.scale.set(0.85, 0.7, 1.15);
    ring.position.set(Math.sin(t * 1.4) * radius * 0.12, -radius * (0.18 + t * 0.22), -radius * (0.82 + t * 0.42));
    ring.castShadow = true;
    tail.add(ring);
  }
  group.add(tail);

  for (const side of [-1, 1]) {
    const claw = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.07, 8, 6), materials.skin);
    claw.scale.set(0.7, 0.45, 1.3);
    claw.position.set(side * radius * 0.22, -radius * 0.62, radius * 0.42);
    claw.castShadow = true;
    group.add(claw);
  }

  return group;
}

function addShield(
  group: THREE.Group,
  radius: number,
  material: THREE.Material,
  zFactor: number,
  thickness: number,
): void {
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.98, 28, 16, 0, Math.PI * 2, 0, Math.PI * thickness),
    material,
  );
  shield.rotation.x = zFactor < 0 ? -Math.PI / 2 : Math.PI / 2;
  shield.castShadow = true;
  shield.receiveShadow = true;
  group.add(shield);
}
