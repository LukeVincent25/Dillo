import * as THREE from "three";
import type { MaterialKit } from "./materials";

/** Rolled nine-banded armadillo. Head-tail axis is +Z so the chase camera sees the tucked face. */
export function createArmadillo(radius: number, materials: MaterialKit): THREE.Group {
  const group = new THREE.Group();
  group.name = "armadillo";

  const body = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.97, 72, 48), materials.shell);
  body.rotation.x = Math.PI / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  addShield(group, radius, materials.scute, 0.62, 0.42);
  addShield(group, radius, materials.scute, -0.58, 0.46);

  const bandCount = 9;
  for (let i = 0; i < bandCount; i++) {
    const t = (i + 0.5) / bandCount;
    const z = THREE.MathUtils.lerp(-radius * 0.46, radius * 0.5, t);
    const ringRadius = Math.sqrt(Math.max(0.0001, radius * radius - z * z));
    const ridge = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius * 1.004, radius * 0.03, 12, 64),
      materials.scute,
    );
    ridge.position.z = z;
    ridge.castShadow = true;
    ridge.receiveShadow = true;
    group.add(ridge);

    const seamZ = THREE.MathUtils.lerp(-radius * 0.46, radius * 0.5, i / bandCount);
    const seamR = Math.sqrt(Math.max(0.0001, radius * radius * 0.955 * 0.955 - seamZ * seamZ));
    const seam = new THREE.Mesh(new THREE.TorusGeometry(seamR, radius * 0.014, 8, 48), materials.seam);
    seam.position.z = seamZ;
    group.add(seam);
  }

  const scuteGeo = new THREE.SphereGeometry(radius * 0.07, 7, 5);
  scuteGeo.scale(1.35, 0.28, 0.95);
  const scuteCount = 96;
  const scutes = new THREE.InstancedMesh(scuteGeo, materials.scute, scuteCount);
  scutes.castShadow = true;
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  let placed = 0;
  for (let i = 0; i < scuteCount; i++) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const z = 0.72 - (i / (scuteCount - 1)) * 1.28;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const theta = golden * i;
    const normal = new THREE.Vector3(Math.cos(theta) * r, Math.sin(theta) * r, z);
    dummy.position.copy(normal).multiplyScalar(radius * 0.985);
    dummy.quaternion.setFromUnitVectors(up, normal);
    dummy.rotateY(theta);
    dummy.updateMatrix();
    scutes.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  scutes.count = placed;
  scutes.instanceMatrix.needsUpdate = true;
  group.add(scutes);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.2, 16, 12), materials.skin);
  snout.scale.set(0.7, 0.5, 1.15);
  snout.position.set(0, -radius * 0.12, radius * 0.8);
  snout.castShadow = true;
  group.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.06, 10, 8), materials.skin);
  nose.scale.set(1, 0.75, 1.05);
  nose.position.set(0, -radius * 0.14, radius * 0.94);
  group.add(nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.1, 12, 10), materials.skin);
    ear.scale.set(0.38, 1.2, 0.34);
    ear.position.set(side * radius * 0.32, radius * 0.06, radius * 0.7);
    ear.rotation.z = side * 0.4;
    ear.castShadow = true;
    group.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.028, 8, 6), materials.seam);
    eye.position.set(side * radius * 0.15, radius * 0.02, radius * 0.88);
    group.add(eye);
  }

  const tail = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.11, 12, 10), materials.shell);
  tail.scale.set(0.5, 0.38, 1.4);
  tail.position.set(0, -radius * 0.18, -radius * 0.82);
  tail.castShadow = true;
  group.add(tail);

  return group;
}

function addShield(
  group: THREE.Group,
  radius: number,
  material: THREE.Material,
  zFactor: number,
  thickness: number,
): void {
  const z = radius * zFactor;
  const ringRadius = Math.sqrt(Math.max(0.0001, radius * radius - z * z));
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(ringRadius * 0.98, 28, 16, 0, Math.PI * 2, 0, Math.PI * thickness),
    material,
  );
  shield.position.z = z * 0.15;
  if (zFactor < 0) shield.rotation.x = Math.PI;
  shield.castShadow = true;
  shield.receiveShadow = true;
  group.add(shield);
}
