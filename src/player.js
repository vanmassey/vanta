import * as THREE from 'three';
import { makeHumanoid, animateHumanoid, makeGunMesh } from './figures.js';
import { clamp, damp, angleDamp } from './utils.js';
import { WEAPONS } from './weapons.js';

const raycaster = new THREE.Raycaster();

export class Player {
  constructor(game) {
    this.game = game;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vy = 0;
    this.yaw = 0;
    this.pitch = -0.08;
    this.health = 100;
    this.maxHealth = 100;
    this.weave = false;
    this.magsExtended = false;
    this.inCar = null;
    this.isSprinting = false;
    this.aiming = false;
    this.fireHeld = false;
    this.firePressed = false;
    this.fireTimer = 0;
    this.reloadTimer = 0;
    this.regenTimer = 0;
    this.lastDamage = -99;
    this.interactTarget = null;
    this.moving = 0;

    this.owned = new Set(['k5']);
    this.current = 'k5';
    this.ammo = {};
    for (const id of this.owned) {
      const w = WEAPONS[id];
      this.ammo[id] = { mag: w.mag, reserve: w.ammoStart };
    }

    this.figure = makeHumanoid({
      torso: 0x2a3140, head: 0x1a1e28, limbs: 0x20252f,
      glow: 0x003344, visor: 0x00e5ff
    });
    this.group = this.figure.group;
    game.scene.add(this.group);

    this.gunMeshes = {};
    for (const id of Object.keys(WEAPONS)) {
      const g = makeGunMesh(id === 'havoc' ? 0x2a2018 : id === 'lance' ? 0x1a2430 : 0x14161c);
      g.visible = false;
      g.rotation.y = Math.PI;
      this.group.add(g);
      g.position.set(0.32, 1.15, 0.32);
      this.gunMeshes[id] = g;
    }
    this.gunMeshes.k5.visible = true;

    this.muzzleLight = new THREE.PointLight(0xffcc88, 0, 14, 2);
    this.muzzleLight.position.set(0.32, 1.25, 0.6);
    this.group.add(this.muzzleLight);

    this.camera = game.camera;
  }

  get weapon() { return WEAPONS[this.current]; }

  giveWeapon(id) {
    if (this.owned.has(id)) {
      this.ammo[id].reserve += WEAPONS[id].ammoStart / 2;
      return;
    }
    this.owned.add(id);
    this.ammo[id] = { mag: this.magSize(id), reserve: WEAPONS[id].ammoStart };
    this.switchTo(id);
  }

  magSize(id) {
    const w = WEAPONS[id];
    return this.magsExtended ? Math.round(w.mag * 1.5) : w.mag;
  }

  switchTo(id) {
    if (!this.owned.has(id)) return;
    this.current = id;
    for (const k of Object.keys(this.gunMeshes)) this.gunMeshes[k].visible = k === id;
    this.reloadTimer = 0;
    this.game.ui.toast(this.weapon.name);
  }

  addAmmoReserve(frac) {
    for (const id of this.owned) {
      this.ammo[id].reserve += Math.ceil(WEAPONS[id].ammoStart * frac);
    }
  }

  damage(n) {
    if (this.game.cheatGod) return;
    this.health -= n;
    this.lastDamage = this.game.time;
    this.game.ui.damageFlash();
    this.game.audio.hurt();
    this.game.cameraShake(0.25);
    if (this.health <= 0) {
      this.health = 0;
      this.game.playerDied();
    }
  }

  healFull() {
    this.health = this.maxHealth;
  }

  applyUpgrade(id) {
    if (id === 'weave') { this.weave = true; this.maxHealth = 150; this.healFull(); }
    if (id === 'mags') {
      this.magsExtended = true;
      for (const wid of this.owned) this.ammo[wid].mag = this.magSize(wid);
    }
  }

  update(dt, input) {
    const game = this.game;

    this.fireTimer -= dt;
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.finishReload();
    }
    this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 60);

    if (this.inCar) {
      this.pos.copy(this.inCar.pos);
      this.group.visible = false;
      this.updateCamera(dt);
      return;
    }
    this.group.visible = true;

    let mx = 0, mz = 0;
    if (input.forward) mz += 1;
    if (input.back) mz -= 1;
    if (input.left) mx -= 1;
    if (input.right) mx += 1;
    const len = Math.hypot(mx, mz);
    this.isSprinting = input.sprint && mz > 0 && !this.aiming;
    this.aiming = input.aim;
    let speed = this.aiming ? 2.6 : (this.isSprinting ? 9 : 5.4);

    let vx = 0, vz = 0;
    if (len > 0) {
      mx /= len; mz /= len;
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
      vx = (fx * mz + rx * mx) * speed;
      vz = (fz * mz + rz * mx) * speed;
    }

    if (input.jump && this.pos.y <= 0.001) {
      this.vy = 6.2;
      input.jump = false;
    }
    this.vy -= 15 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; }

    this.pos.x += vx * dt;
    this.pos.z += vz * dt;
    game.world.resolveCollision(this.pos, 0.45);

    this.moving = len > 0 ? speed : 0;
    const targetRot = this.aiming || this.fireHeld ? this.yaw : (len > 0 ? Math.atan2(vx, vz) : this.group.rotation.y);
    this.group.rotation.y = angleDamp(this.group.rotation.y, targetRot, 12, dt);
    animateHumanoid(this.figure, game.time, this.moving, this.aiming || this.fireHeld);
    this.group.position.copy(this.pos);

    if (this.health < this.maxHealth && game.time - this.lastDamage > 6) {
      this.health = Math.min(this.maxHealth, this.health + 7 * dt);
    }

    if (this.fireHeld || this.firePressed) {
      this.tryFire();
    }
    this.firePressed = false;

    this.updateCamera(dt);
  }

  tryFire() {
    const game = this.game;
    const w = this.weapon;
    if (this.reloadTimer > 0) return;
    if (!w.auto && !this.firePressed) return;
    if (this.fireTimer > 0) return;
    const a = this.ammo[this.current];
    if (a.mag <= 0) {
      if (this.firePressed) {
        game.audio.deny();
        this.startReload();
      }
      return;
    }
    this.fireTimer = 60 / w.rpm;
    a.mag--;
    game.audio.gunshot(w.shotSound);
    this.muzzleLight.intensity = 3;
    game.cameraShake(0.08);

    const camPos = this.camera.position;
    const origin = new THREE.Vector3();
    this.camera.getWorldPosition(origin);

    for (let p = 0; p < w.pellets; p++) {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const spread = w.spread * (this.aiming ? 0.55 : 1) * (this.isSprinting ? 1.8 : 1);
      dir.x += (Math.random() - 0.5) * spread * 2;
      dir.y += (Math.random() - 0.5) * spread * 2;
      dir.z += (Math.random() - 0.5) * spread * 2;
      dir.normalize();

      const targets = game.world.hitMeshes.slice();
      for (const e of game.enemies) {
        if (e.dead) continue;
        e.figure.torso.userData.enemy = e;
        e.figure.head.userData.enemy = e;
        e.figure.head.userData.headshot = true;
        targets.push(e.figure.torso, e.figure.head);
      }
      if (game.boss && !game.boss.dead) {
        game.boss.headMesh.userData.enemy = game.boss;
        game.boss.headMesh.userData.headshot = true;
        targets.push(game.boss.headMesh);
      }

      raycaster.set(origin, dir);
      raycaster.far = w.range;
      const hits = raycaster.intersectObjects(targets, false);
      let end = origin.clone().addScaledVector(dir, w.range);
      if (hits.length > 0) {
        const h = hits[0];
        end = h.point.clone();
        if (h.object.userData.enemy) {
          const falloff = w.id === 'havoc' ? clamp(1 - (h.distance / w.range) * 0.7, 0.25, 1) : 1;
          game.damageEnemy(h.object.userData.enemy, w.damage * falloff, !!h.object.userData.headshot);
        } else {
          game.spawnImpact(h.point);
        }
      }
      const muzzle = new THREE.Vector3();
      this.gunMeshes[this.current].getWorldPosition(muzzle);
      game.spawnTracer(muzzle, end, 0xffe9a0);
    }
    game.alertEnemiesAt(this.pos.x, this.pos.z, 34);
  }

  startReload() {
    const a = this.ammo[this.current];
    if (this.reloadTimer > 0 || a.mag >= this.magSize(this.current) || a.reserve <= 0) return;
    this.reloadTimer = this.weapon.reload;
    this.game.audio.reload();
  }

  finishReload() {
    const a = this.ammo[this.current];
    const size = this.magSize(this.current);
    const need = size - a.mag;
    const take = Math.min(need, a.reserve);
    a.mag += take;
    a.reserve -= take;
  }

  updateCamera(dt) {
    const game = this.game;
    const head = this.inCar
      ? new THREE.Vector3(this.inCar.pos.x, 2.1, this.inCar.pos.z)
      : this.pos.clone().add(new THREE.Vector3(0, 1.55, 0));

    const dist = this.inCar ? 8.5 : (this.aiming ? 2.3 : 4.3);
    const height = this.inCar ? 2.2 : (this.aiming ? 0.35 : 0.55);
    const side = this.inCar ? 0 : (this.aiming ? 0.75 : 0.45);

    const look = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));

    const desired = head.clone()
      .addScaledVector(look, -dist)
      .addScaledVector(right, side)
      .add(new THREE.Vector3(0, height, 0));

    const back = desired.clone().sub(head);
    const backLen = back.length();
    raycaster.set(head, back.normalize());
    raycaster.far = backLen;
    const hits = raycaster.intersectObjects(game.world.hitMeshes, false);
    let camPos = desired;
    if (hits.length > 0) {
      const d = Math.max(0.6, hits[0].distance - 0.3);
      camPos = head.clone().addScaledVector(back, d);
    }

    this.camera.position.lerp(camPos, 1 - Math.exp(-22 * dt));
    const lookTarget = head.clone().addScaledVector(look, 10);
    this.camera.lookAt(lookTarget);
    this.camera.position.y = Math.max(this.camera.position.y, 0.5);
  }

  serialize() {
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z],
      health: this.health, maxHealth: this.maxHealth,
      weave: this.weave, magsExtended: this.magsExtended,
      owned: [...this.owned], current: this.current,
      ammo: JSON.parse(JSON.stringify(this.ammo)),
      yaw: this.yaw
    };
  }

  deserialize(d) {
    this.pos.set(d.pos[0], d.pos[1], d.pos[2]);
    this.health = d.health;
    this.maxHealth = d.maxHealth;
    this.weave = d.weave;
    this.magsExtended = d.magsExtended;
    this.owned = new Set(d.owned);
    this.current = d.current;
    this.ammo = d.ammo;
    this.yaw = d.yaw || 0;
    for (const k of Object.keys(this.gunMeshes)) this.gunMeshes[k].visible = k === this.current;
  }
}
