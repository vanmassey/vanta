import * as THREE from 'three';
import { mulberry32, pick, rand, clamp } from './utils.js';

export const GRID = 8;
export const BLOCK = 64;
export const ROAD = 18;
export const PITCH = 82;
export const HALF = (GRID * PITCH) / 2;
export const SPAN = 2 * (HALF + 41);

export const LOCATIONS = {
  start: { x: 0, z: 220 },
  stash: { x: 5, z: 238 },
  noodleBar: { x: -153, z: -20 },
  relay: { x: -282, z: 158 },
  club: { x: -238, z: 138 },
  courierDrop: { x: 242, z: -116 },
  docksGate: { x: 0, z: 248 },
  dockTerminalA: { x: -60, z: 250 },
  dockTerminalB: { x: 60, z: 250 },
  spirePlaza: { x: -41, z: -14 },
  bossSpawn: { x: -70, z: -41 },
  kiosk: { x: 0, z: 240 },
  escapePoint: { x: 0, z: 120 }
};

const NEON_TEXTS = [
  'NOODLE 24H', 'XIANG HE', 'RIBS', 'THE DEAD CHANNEL', 'LATTICE HOTEL',
  'SINKHOLE PAWN', 'GLOW', 'KOPI', 'ROWS 14', 'CASH 4 CHROME', 'BATHHOUSE',
  'ORBITAL CINEMA', 'BLOOD BANK', 'VEG', 'LOCKER 7', 'KIOWA ARMS',
  'HARMONY CLINIC', 'DEBT RELIEF', 'MEDITEMP', 'AXIOM', 'NIGHT MARKET',
  'VAPE', 'TAXI', 'LIVE GIRLS', 'RAMEN', 'FUTURO', 'SUSHI CHROME', 'PAWN',
  'COURIERS WANTED', 'OLD BAND RADIO'
];

const NEON_COLORS = [0xff2d78, 0x00e5ff, 0xff9a1f, 0x7cff4f, 0xb44cff, 0xff4f4f];

function windowTexture(rng) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#05070c';
  ctx.fillRect(0, 0, 128, 256);
  const litColors = ['#ffd9a0', '#a0c8ff', '#ffe9c8', '#9fffe0', '#ffb0d0'];
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 6; x++) {
      if (rng() < 0.30) {
        ctx.fillStyle = pick(rng, litColors);
        ctx.globalAlpha = 0.35 + rng() * 0.65;
      } else {
        ctx.fillStyle = '#0a0f1a';
        ctx.globalAlpha = 1;
      }
      ctx.fillRect(6 + x * 20, 8 + y * 15, 13, 8);
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function textTexture(text, color, bg = '#08060e') {
  const c = document.createElement('canvas');
  const pad = 20;
  const probe = c.getContext('2d');
  probe.font = 'bold 72px Arial, sans-serif';
  const w = Math.max(256, Math.ceil(probe.measureText(text).width) + pad * 2);
  c.width = w; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, 128);
  ctx.font = 'bold 72px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 24;
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, 68);
  ctx.fillText(text, w / 2, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: w / 128 };
}

function groundTexture() {
  const S = 4096;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const px = (w) => ((w + HALF + 41) / SPAN) * S;
  const scale = S / SPAN;

  ctx.fillStyle = '#0b0d13';
  ctx.fillRect(0, 0, S, S);

  ctx.fillStyle = '#181c25';
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const x0 = -HALF + i * PITCH + ROAD / 2;
      const z0 = -HALF + j * PITCH + ROAD / 2;
      ctx.fillRect(px(x0), px(z0), BLOCK * scale, BLOCK * scale);
    }
  }

  ctx.fillStyle = '#10131b';
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const x0 = -HALF + i * PITCH + ROAD / 2 + 4;
      const z0 = -HALF + j * PITCH + ROAD / 2 + 4;
      ctx.fillRect(px(x0), px(z0), (BLOCK - 8) * scale, (BLOCK - 8) * scale);
    }
  }

  ctx.strokeStyle = '#3a3f2a';
  ctx.lineWidth = Math.max(2, 0.5 * scale);
  ctx.setLineDash([6 * scale, 6 * scale]);
  for (let i = 0; i <= GRID; i++) {
    const p = px(-HALF + i * PITCH);
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];
    this.hitMeshes = [];
    this.interactables = [];
    this.parkedCars = [];
    this.blinkers = [];
    this.billboards = [];
    this.rng = mulberry32(20870311);
    this.build();
  }

  addCollider(minX, maxX, minZ, maxZ) {
    this.colliders.push({ minX, maxX, minZ, maxZ });
  }

  build() {
    const rng = this.rng;
    const scene = this.scene;

    scene.background = new THREE.Color(0x05070e);
    scene.fog = new THREE.Fog(0x070a12, 55, 470);

    const hemi = new THREE.HemisphereLight(0x33415e, 0x0a0c12, 0.85);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0x7fa0e0, 0.35);
    dir.position.set(120, 300, -80);
    scene.add(dir);
    scene.add(new THREE.AmbientLight(0x141824, 0.9));

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(SPAN, SPAN),
      new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.name = 'ground';
    scene.add(ground);
    this.hitMeshes.push(ground);

    const starGeo = new THREE.BufferGeometry();
    const starPos = [];
    for (let i = 0; i < 700; i++) {
      const th = rng() * Math.PI * 2, ph = rng() * Math.PI * 0.42;
      const r = 850;
      starPos.push(r * Math.sin(ph + 0.12) * Math.cos(th), r * Math.cos(ph) + 60, r * Math.sin(ph + 0.12) * Math.sin(th));
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x8ea6c8, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7 })));

    this.buildBlocks();
    this.buildStreetlights();
    this.buildNeon();
    this.buildBillboards();
    this.buildParkedCars();
    this.buildRain();
    this.buildLandmarkLights();
    this.buildInteractableProps();
  }

  buildInteractableProps() {
    const term = (x, z, color, h = 1.2) => {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, h, 0.7),
        new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.5, metalness: 0.6 })
      );
      body.position.set(x, h / 2, z);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.8, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 1.6 })
      );
      screen.position.set(x, h * 0.72, z - 0.36);
      screen.rotation.y = Math.PI;
      this.scene.add(body, screen);
      this.addCollider(x - 0.6, x + 0.6, z - 0.4, z + 0.4);
      const glow = new THREE.PointLight(color, 10, 7, 2);
      glow.position.set(x, h, z);
      this.scene.add(glow);
    };

    term(LOCATIONS.kiosk.x, LOCATIONS.kiosk.z, 0x00e5ff, 2.0);

    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.9, 1.0),
      new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.9 })
    );
    crate.position.set(LOCATIONS.stash.x, 0.45, LOCATIONS.stash.z);
    const crateGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.08, 1.02),
      new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff9a1f, emissiveIntensity: 1.4 })
    );
    crateGlow.position.set(LOCATIONS.stash.x, 0.9, LOCATIONS.stash.z);
    this.scene.add(crate, crateGlow);
    this.addCollider(LOCATIONS.stash.x - 0.7, LOCATIONS.stash.x + 0.7, LOCATIONS.stash.z - 0.5, LOCATIONS.stash.z + 0.5);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.4, 10, 6),
      new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.7, roughness: 0.4 })
    );
    mast.position.set(LOCATIONS.relay.x, 5, LOCATIONS.relay.z);
    const dish = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 0.4, 1.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x3a404c, metalness: 0.6, roughness: 0.5, emissive: 0x001a22, emissiveIntensity: 0.6 })
    );
    dish.position.set(LOCATIONS.relay.x, 10.4, LOCATIONS.relay.z);
    dish.rotation.z = 0.7;
    this.scene.add(mast, dish);
    this.addCollider(LOCATIONS.relay.x - 0.5, LOCATIONS.relay.x + 0.5, LOCATIONS.relay.z - 0.5, LOCATIONS.relay.z + 0.5);

    term(LOCATIONS.dockTerminalA.x, LOCATIONS.dockTerminalA.z, 0xff9a1f);
    term(LOCATIONS.dockTerminalB.x, LOCATIONS.dockTerminalB.z, 0xff9a1f);

    for (let n = 0; n < 3; n++) {
      const locker = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 2.2, 0.8),
        new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.6, metalness: 0.5 })
      );
      locker.position.set(LOCATIONS.courierDrop.x - 2.7 + n * 2.7, 1.1, LOCATIONS.courierDrop.z);
      this.scene.add(locker);
      this.addCollider(locker.position.x - 1.3, locker.position.x + 1.3, LOCATIONS.courierDrop.z - 0.4, LOCATIONS.courierDrop.z + 0.4);
    }
    const lockerGlow = new THREE.PointLight(0xb44cff, 14, 10, 2);
    lockerGlow.position.set(LOCATIONS.courierDrop.x, 2.6, LOCATIONS.courierDrop.z);
    this.scene.add(lockerGlow);

    for (const [dx, dz] of [[-41, -3], [-4, -41], [-78, -41]]) {
      term(dx, dz, 0xff3344, 1.4);
    }
  }

  buildBlocks() {
    const rng = this.rng;
    const scene = this.scene;
    const winTex = [];
    for (let v = 0; v < 6; v++) winTex.push(windowTexture(rng));

    const dockRow = 7;

    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        const cx = -HALF + i * PITCH + PITCH / 2;
        const cz = -HALF + j * PITCH + PITCH / 2;
        const dc = Math.hypot(cx, cz);

        if (i === 3 && j === 3) { this.buildSpireBlock(cx, cz); continue; }
        if (j === dockRow) { this.buildDockBlock(cx, cz, i); continue; }

        const isPark = (i === 2 && j === 4) || (i === 5 && j === 5);
        if (isPark) { this.buildParkBlock(cx, cz); continue; }

        const inner = BLOCK - 8;
        const slots = [];
        const split = rng();
        if (split < 0.35) {
          slots.push({ x: cx, z: cz, w: inner * rand(rng, 0.6, 0.9), d: inner * rand(rng, 0.6, 0.9) });
        } else if (split < 0.75) {
          const w1 = inner * rand(rng, 0.35, 0.48);
          slots.push({ x: cx - (inner - w1) / 2, z: cz, w: w1, d: inner * rand(rng, 0.6, 0.95) });
          slots.push({ x: cx + (inner - w1) / 2, z: cz, w: inner - w1 - 2, d: inner * rand(rng, 0.6, 0.95) });
        } else {
          const w = inner * rand(rng, 0.4, 0.55);
          const d1 = inner * rand(rng, 0.38, 0.5);
          slots.push({ x: cx, z: cz - (inner - d1) / 2, w, d: d1 });
          slots.push({ x: cx, z: cz + (inner - d1) / 2, w: inner * rand(rng, 0.5, 0.8), d: inner - d1 - 2 });
        }

        for (const s of slots) {
          const h = dc < 130 ? rand(rng, 50, 135) : dc < 240 ? rand(rng, 22, 75) : rand(rng, 10, 38);
          this.addBuilding(s.x, s.z, s.w, s.d, h, winTex[Math.floor(rng() * winTex.length)], rng);
        }

        if (rng() < 0.5) this.addClubSign(cx + rand(rng, -18, 18), cz, NEON_TEXTS, rng);
      }
    }
  }

  addBuilding(x, z, w, d, h, tex, rng) {
    const t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(1, Math.round(w / 9)), Math.max(1, Math.round(h / 16)));
    const mat = new THREE.MeshStandardMaterial({
      color: 0x141821, map: t, emissiveMap: t,
      emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.85, metalness: 0.1
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, h / 2, z);
    this.scene.add(mesh);
    this.hitMeshes.push(mesh);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.6, 0.5, d + 0.6),
      new THREE.MeshStandardMaterial({ color: 0x0a0d14, roughness: 1 })
    );
    roof.position.set(x, h + 0.2, z);
    this.scene.add(roof);

    if (h > 8 && rng() < 0.7) {
      const ac = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.25, 1.6, d * 0.25),
        new THREE.MeshStandardMaterial({ color: 0x11141c, roughness: 1 })
      );
      ac.position.set(x + rand(rng, -w * 0.2, w * 0.2), h + 1.2, z + rand(rng, -d * 0.2, d * 0.2));
      this.scene.add(ac);
    }
    if (h > 55 && rng() < 0.6) {
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.2, 12, 5),
        new THREE.MeshStandardMaterial({ color: 0x1a1e28 })
      );
      mast.position.set(x, h + 6.4, z);
      this.scene.add(mast);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2222, emissiveIntensity: 2 })
      );
      beacon.position.set(x, h + 12.6, z);
      this.scene.add(beacon);
      this.blinkers.push(beacon);
    }

    this.addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
  }

  addClubSign(x, z, texts, rng) {
    const color = pick(rng, NEON_COLORS);
    const { tex, aspect } = textTexture(pick(rng, texts), '#' + new THREE.Color(color).getHexString());
    const h = rand(rng, 6, 22);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(6 * aspect, 6),
      new THREE.MeshBasicMaterial({ map: tex, transparent: false, side: THREE.DoubleSide, fog: true })
    );
    mesh.position.set(x, h, z);
    const rot = Math.floor(rng() * 4) * (Math.PI / 2);
    mesh.rotation.y = rot;
    mesh.translateZ(0.15);
    this.scene.add(mesh);
    if (rng() < 0.25) {
      const light = new THREE.PointLight(color, 40, 40, 2);
      light.position.set(x, h, z);
      this.scene.add(light);
    }
  }

  buildStreetlights() {
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 7, 6);
    poleGeo.translate(0, 3.5, 0);
    const armGeo = new THREE.BoxGeometry(0.08, 0.08, 2.2);
    armGeo.translate(0, 6.9, -1.0);
    const headGeo = new THREE.BoxGeometry(0.5, 0.14, 0.9);
    const positions = [];
    for (let i = 0; i <= GRID; i++) {
      for (let j = 0; j <= GRID; j++) {
        if ((i + j) % 2 !== 0) continue;
        const x = -HALF + i * PITCH + 8.2;
        const z = -HALF + j * PITCH + 8.2;
        positions.push(x, z);
      }
    }
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x151820 }), positions.length);
    const arms = new THREE.InstancedMesh(armGeo, new THREE.MeshStandardMaterial({ color: 0x151820 }), positions.length);
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffe9b8, emissiveIntensity: 1.6 }), positions.length);
    const m = new THREE.Matrix4();
    for (let k = 0; k < positions.length / 2; k++) {
      const x = positions[k * 2], z = positions[k * 2 + 1];
      m.makeTranslation(x, 0, z); poles.setMatrixAt(k, m);
      m.makeTranslation(x, 0, z); arms.setMatrixAt(k, m);
      m.makeTranslation(x, 6.85, z - 2.0); heads.setMatrixAt(k, m);
    }
    this.scene.add(poles, arms, heads);
  }

  buildNeon() {
    const rng = this.rng;
    for (let n = 0; n < 26; n++) {
      const i = Math.floor(rng() * GRID), j = Math.floor(rng() * GRID);
      const cx = -HALF + i * PITCH + PITCH / 2;
      const cz = -HALF + j * PITCH + PITCH / 2;
      const side = Math.floor(rng() * 4);
      const off = BLOCK / 2 - 2;
      let x = cx, z = cz, ry = 0;
      if (side === 0) { z = cz - off; ry = 0; }
      else if (side === 1) { z = cz + off; ry = Math.PI; }
      else if (side === 2) { x = cx - off; ry = -Math.PI / 2; }
      else { x = cx + off; ry = Math.PI / 2; }
      this.addClubSign(x, z, NEON_TEXTS, rng);
    }
  }

  buildBillboards() {
    const rng = this.rng;
    const ads = [
      ['AXIOM', 'CERTAINTY, DELIVERED.', 0x00e5ff],
      ['NUKA-COLA', 'TASTE THE FUTURE', 0xff2d78],
      ['COURIERS WANTED', 'ASK FOR MARROW', 0xff9a1f],
      ['THE LATTICE', 'IT IS TRUE BECAUSE WE SAY', 0xb44cff]
    ];
    ads.forEach((ad, idx) => {
      const { tex, aspect } = textTexture(ad[0] + ' — ' + ad[1], '#' + new THREE.Color(ad[2]).getHexString());
      const w = 16, h = 16 / aspect;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
      );
      const spots = [[0, 40], [123, -41], [-164, 205], [41, -123]];
      const [x, z] = spots[idx % spots.length];
      mesh.position.set(x, 26 + idx * 4, z);
      mesh.rotation.y = idx * 1.3;
      this.scene.add(mesh);
      this.billboards.push(mesh);
    });
  }

  buildParkedCars() {
    const rng = this.rng;
    const colors = [0x8a1020, 0x10355a, 0x2a2a30, 0x5a4a10, 0x1d5c46, 0x3a1d5c, 0x555a66];
    for (let n = 0; n < 26; n++) {
      const along = rng() < 0.5;
      const roadIdx = Math.floor(rng() * (GRID + 1));
      const lane = rng() < 0.5 ? -5.6 : 5.6;
      const t = rand(rng, -HALF + 30, HALF - 30);
      let x, z, heading;
      if (along) {
        const rx = -HALF + roadIdx * PITCH + lane;
        x = rx; z = t; heading = lane < 0 ? Math.PI : 0;
        if (Math.abs(t) < 14) continue;
      } else {
        const rz = -HALF + roadIdx * PITCH + lane;
        x = t; z = rz; heading = lane < 0 ? Math.PI / 2 : -Math.PI / 2;
        if (Math.abs(t) < 14) continue;
      }
      if (Math.hypot(x - LOCATIONS.start.x, z - LOCATIONS.start.z) < 20) continue;
      this.parkedCars.push({ x, z, heading, color: pick(rng, colors) });
    }
  }

  buildRain() {
    const count = 1400;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rand(this.rng, -45, 45);
      pos[i * 3 + 1] = rand(this.rng, 0, 60);
      pos[i * 3 + 2] = rand(this.rng, -45, 45);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0x5a708e, size: 0.09, transparent: true, opacity: 0.5, fog: false
    }));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  updateRain(dt, camPos) {
    if (!this.rain) return;
    const p = this.rain.geometry.attributes.position;
    const arr = p.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= dt * 26;
      arr[i] += dt * 3.5;
      if (arr[i + 1] < 0) {
        arr[i + 1] = 55;
        arr[i] = camPos.x + rand(Math.random, -45, 45);
        arr[i + 2] = camPos.z + rand(Math.random, -45, 45);
      }
      if (arr[i] > camPos.x + 45) arr[i] -= 90;
    }
    p.needsUpdate = true;
  }

  buildSpireBlock(cx, cz) {
    const rng = this.rng;
    const scene = this.scene;
    const spireTex = windowTexture(rng);

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(30, 30, 0.3, 32),
      new THREE.MeshStandardMaterial({ color: 0x10141d, roughness: 0.6, metalness: 0.4 })
    );
    plaza.position.set(cx, 0.15, cz);
    scene.add(plaza);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(24, 0.25, 8, 64),
      new THREE.MeshStandardMaterial({ color: 0x001a20, emissive: 0x00e5ff, emissiveIntensity: 1.6 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, 0.45, cz);
    scene.add(ring);

    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 14, 150, 4),
      new THREE.MeshStandardMaterial({ color: 0x0c1018, roughness: 0.3, metalness: 0.8, emissive: 0x001820, emissiveIntensity: 0.5 })
    );
    tower.position.set(cx, 75, cz);
    tower.rotation.y = Math.PI / 4;
    scene.add(tower);
    this.hitMeshes.push(tower);

    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(2, 7, 18, 4),
      new THREE.MeshStandardMaterial({ color: 0x0c1018, metalness: 0.9, roughness: 0.2, emissive: 0x00e5ff, emissiveIntensity: 0.7 })
    );
    crown.position.set(cx, 159, cz);
    crown.rotation.y = Math.PI / 4;
    scene.add(crown);

    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.4, 26, 5),
      new THREE.MeshStandardMaterial({ color: 0x1a1e28 })
    );
    antenna.position.set(cx, 181, cz);
    scene.add(antenna);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2222, emissiveIntensity: 2.5 })
    );
    beacon.position.set(cx, 194, cz);
    scene.add(beacon);
    this.blinkers.push(beacon);

    const coreLight = new THREE.PointLight(0x00e5ff, 300, 140, 2);
    coreLight.position.set(cx, 30, cz);
    scene.add(coreLight);

    for (const [dx, dz] of [[-22, -22], [22, -22], [-22, 22], [22, 22]]) {
      this.addBuilding(cx + dx, cz + dz, 14, 14, 18, spireTex, rng);
    }

    this.addCollider(cx - 12, cx + 12, cz - 12, cz + 12);
  }

  buildDockBlock(cx, cz, i) {
    const rng = this.rng;
    const containerColors = [0x8a2f1d, 0x1d6a72, 0xa06a1d, 0x4a4f5a, 0x2d4a2d];
    const count = Math.floor(rand(rng, 6, 12));
    for (let n = 0; n < count; n++) {
      const w = 12, d = 3.2, h = 3.2;
      const x = cx + rand(rng, -24, 24);
      const z = cz + rand(rng, -24, 24);
      const stack = Math.floor(rand(rng, 1, 3.4));
      for (let s = 0; s < stack; s++) {
        const c = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({ color: pick(rng, containerColors), roughness: 0.85, metalness: 0.3 })
        );
        c.position.set(x, h / 2 + s * h, z);
        c.rotation.y = rand(rng, -0.12, 0.12);
        this.scene.add(c);
        this.hitMeshes.push(c);
      }
      this.addCollider(x - w / 2, x + w / 2, z - d / 2 - 0.3, z + d / 2 + 0.3);
    }
    if (i === 3) {
      const crane = new THREE.Mesh(
        new THREE.BoxGeometry(3, 40, 3),
        new THREE.MeshStandardMaterial({ color: 0xc2881d, roughness: 0.7, metalness: 0.4, emissive: 0x1a1000, emissiveIntensity: 0.4 })
      );
      crane.position.set(cx, 20, cz - 26);
      this.scene.add(crane);
      this.addCollider(cx - 2, cx + 2, cz - 28, cz - 24);
    }
  }

  buildParkBlock(cx, cz) {
    const rng = this.rng;
    const ground2 = new THREE.Mesh(
      new THREE.PlaneGeometry(BLOCK - 8, BLOCK - 8),
      new THREE.MeshStandardMaterial({ color: 0x0e1a12, roughness: 1 })
    );
    ground2.rotation.x = -Math.PI / 2;
    ground2.position.set(cx, 0.05, cz);
    this.scene.add(ground2);
    for (let n = 0; n < 12; n++) {
      const x = cx + rand(rng, -26, 26), z = cz + rand(rng, -26, 26);
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.24, rand(rng, 2.4, 4.2), 5),
        new THREE.MeshStandardMaterial({ color: 0x1c140e, roughness: 1 })
      );
      trunk.position.set(x, trunk.geometry.parameters.height / 2, z);
      this.scene.add(trunk);
      const crown = new THREE.Mesh(
        new THREE.IcosahedronGeometry(rand(rng, 1.4, 2.6), 0),
        new THREE.MeshStandardMaterial({ color: 0x123020, roughness: 1, flatShading: true })
      );
      crown.position.set(x, trunk.geometry.parameters.height + 1, z);
      this.scene.add(crown);
      this.addCollider(x - 0.3, x + 0.3, z - 0.3, z + 0.3);
    }
    const lamp = new THREE.PointLight(0x9fd8b0, 30, 45, 2);
    lamp.position.set(cx, 6, cz);
    this.scene.add(lamp);
  }

  buildLandmarkLights() {
    const l1 = new THREE.PointLight(0xff2d78, 60, 70, 2);
    l1.position.set(LOCATIONS.club.x, 12, LOCATIONS.club.z);
    this.scene.add(l1);
    const l2 = new THREE.PointLight(0xff9a1f, 50, 60, 2);
    l2.position.set(LOCATIONS.noodleBar.x, 8, LOCATIONS.noodleBar.z);
    this.scene.add(l2);
    const l3 = new THREE.PointLight(0x00e5ff, 40, 60, 2);
    l3.position.set(LOCATIONS.relay.x, 8, LOCATIONS.relay.z);
    this.scene.add(l3);
  }

  resolveCollision(pos, radius) {
    const B = HALF + 20;
    let hit = false;
    if (pos.x < -B) { pos.x = -B; hit = true; }
    if (pos.x > B) { pos.x = B; hit = true; }
    if (pos.z < -B) { pos.z = -B; hit = true; }
    if (pos.z > B) { pos.z = B; hit = true; }
    for (const c of this.colliders) {
      if (pos.x > c.minX - radius && pos.x < c.maxX + radius &&
          pos.z > c.minZ - radius && pos.z < c.maxZ + radius) {
        const dxL = pos.x - (c.minX - radius);
        const dxR = (c.maxX + radius) - pos.x;
        const dzL = pos.z - (c.minZ - radius);
        const dzR = (c.maxZ + radius) - pos.z;
        const m = Math.min(dxL, dxR, dzL, dzR);
        if (m === dxL) pos.x = c.minX - radius;
        else if (m === dxR) pos.x = c.maxX + radius;
        else if (m === dzL) pos.z = c.minZ - radius;
        else pos.z = c.maxZ + radius;
        hit = true;
      }
    }
    return hit;
  }

  update(dt, camPos, t) {
    for (const b of this.blinkers) {
      b.material.emissiveIntensity = (Math.sin(t * 2.4) > 0.4) ? 2.4 : 0.2;
    }
    this.billboards.forEach((bb, i) => {
      bb.rotation.y += dt * 0.08 * (i % 2 === 0 ? 1 : -1);
    });
    this.updateRain(dt, camPos);
  }
}
