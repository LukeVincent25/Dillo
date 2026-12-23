import * as THREE from "three";
import type { MaterialKit } from "./materials";

/** Rolled armadillo: banded keratin shell over a physics sphere. */
export function createArmadillo(radius: number, materials: MaterialKit): THREE.Group {
  const group = new THREE.Group();
  group.name = "armadillo";

  const body = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.98, 48, 32), materials.shell);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const bandCount = 9;
  for (let i = 0; i < bandCount; i++) {
    const t = (i + 0.5) / bandCount;
    const y = THREE.MathUtils.lerp(-radius * 0.78, radius * 0.78, t);
    const ringRadius = Math.sqrt(Math.max(0.0001, radius * radius - y * y));
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius * 0.995, radius * 0.045, 10, 48),
      i % 2 === 0 ? materials.scute : materials.seam,
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    band.castShadow = true;
    group.add(band);
  }

  const scuteGeo = new THREE.SphereGeometry(radius * 0.11, 8, 6);
  scuteGeo.scale(1.15, 0.42, 0.85);
  const scuteCount = 160;
  const scutes = new THREE.InstancedMesh(scuteGeo, materials.scute, scuteCount);
  scutes.castShadow = true;
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  let placed = 0;
  for (let i = 0; i < scuteCount; i++) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const y = 1 - (i / (scuteCount - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const normal = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
    if (Math.abs(normal.y) > 0.9) continue;
    dummy.position.copy(normal).multiplyScalar(radius * 0.99);
    dummy.quaternion.setFromUnitVectors(up, normal);
    dummy.rotateY(theta);
    dummy.updateMatrix();
    scutes.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  scutes.count = placed;
  scutes.instanceMatrix.needsUpdate = true;
  group.add(scutes);

  const snout = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.16, 12, 10),
    new THREE.MeshPhysicalMaterial({
      color: 0xc98978,
      roughness: 0.55,
      metalness: 0.02,
      clearcoat: 0.2,
    }),
  );
  snout.scale.set(0.7, 0.45, 0.9);
  snout.position.set(0, -radius * 0.15, radius * 0.82);
  snout.castShadow = true;
  group.add(snout);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.09, 10, 8),
      snout.material,
    );
    ear.scale.set(0.55, 1.1, 0.4);
    ear.position.set(side * radius * 0.28, radius * 0.08, radius * 0.78);
    ear.castShadow = true;
    group.add(ear);
  }

  return group;
}
