import * as THREE from 'three';

export function makeHumanoid(palette) {
  const g = new THREE.Group();
  const mat = (c, e = 0, ei = 0) => new THREE.MeshStandardMaterial({
    color: c, roughness: 0.7, metalness: 0.15,
    emissive: e, emissiveIntensity: ei
  });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.3), mat(palette.torso, palette.glow, 0.5));
  torso.position.y = 1.12;
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.28), mat(palette.torso));
  hips.position.y = 0.78;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.3), mat(palette.head, palette.glow, 0.25));
  head.position.y = 1.62;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.02), mat(0x000000, palette.visor || 0x00e5ff, 1.4));
  visor.position.set(0, 1.64, 0.16);

  const armGeo = new THREE.BoxGeometry(0.14, 0.58, 0.16);
  const armL = new THREE.Mesh(armGeo, mat(palette.limbs));
  armL.position.set(-0.34, 1.1, 0);
  const armR = new THREE.Mesh(armGeo, mat(palette.limbs));
  armR.position.set(0.34, 1.1, 0);
  armL.geometry.translate(0, -0.25, 0); armL.position.y = 1.38;
  armR.geometry.translate(0, -0.25, 0); armR.position.y = 1.38;

  const legGeo = new THREE.BoxGeometry(0.18, 0.72, 0.2);
  const legL = new THREE.Mesh(legGeo, mat(palette.limbs));
  legL.geometry.translate(0, -0.32, 0); legL.position.set(-0.14, 0.7, 0);
  const legR = new THREE.Mesh(legGeo, mat(palette.limbs));
  legR.geometry.translate(0, -0.32, 0); legR.position.set(0.14, 0.7, 0);

  g.add(torso, hips, head, visor, armL, armR, legL, legR);
  return { group: g, head, torso, armL, armR, legL, legR };
}

export function animateHumanoid(f, t, speed, aiming) {
  const swing = Math.sin(t * (4 + speed * 1.4)) * Math.min(0.85, 0.25 + speed * 0.14);
  if (speed > 0.1) {
    f.legL.rotation.x = swing;
    f.legR.rotation.x = -swing;
    if (!aiming) {
      f.armL.rotation.x = -swing * 0.8;
      f.armR.rotation.x = swing * 0.8;
    }
  } else {
    f.legL.rotation.x *= 0.85; f.legR.rotation.x *= 0.85;
    f.armL.rotation.x *= 0.85; f.armR.rotation.x *= 0.85;
  }
  if (aiming) {
    f.armR.rotation.x = -Math.PI / 2;
    f.armL.rotation.x = -Math.PI / 2 + 0.15;
  }
}

export function makeGunMesh(color = 0x14161c) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.32), mat);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.24), mat);
  barrel.position.set(0, 0.03, -0.26);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.08), mat);
  grip.position.set(0, -0.11, 0.08);
  grip.rotation.x = 0.3;
  g.add(body, barrel, grip);
  return g;
}

export function makeCarMesh(color, rng) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.65 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0a0b10, roughness: 0.2, metalness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0e141f, roughness: 0.1, metalness: 0.9, emissive: 0x0a2030, emissiveIntensity: 0.4 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 4.4), bodyMat);
  body.position.y = 0.55;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 2.2), glassMat);
  cabin.position.set(0, 1.05, -0.1);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 1.2), bodyMat);
  hood.position.set(0, 0.85, -1.6);
  g.add(body, cabin, hood);

  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [x, z] of [[-1.0, -1.5], [1.0, -1.5], [-1.0, 1.5], [1.0, 1.5]]) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(x, 0.36, z);
    wheels.push(w);
    g.add(w);
  }

  const headMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff2cc, emissiveIntensity: 2.2 });
  for (const x of [-0.65, 0.65]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), headMat);
    h.position.set(x, 0.62, -2.21);
    g.add(h);
  }
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2222, emissiveIntensity: 1.8 });
  for (const x of [-0.65, 0.65]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), tailMat);
    t.position.set(x, 0.62, 2.21);
    g.add(t);
  }

  const underMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00e5ff, emissiveIntensity: 0.9 });
  const under = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 3.9), underMat);
  under.position.y = 0.08;
  g.add(under);

  if (rng && rng() < 0.5) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.6), bodyMat);
    fin.position.set(0, 1.35, 1.2);
    g.add(fin);
  }
  return { group: g, wheels };
}
