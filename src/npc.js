import * as THREE from 'three';
import { makeHumanoid, animateHumanoid, makeGunMesh } from './figures.js';
import { clamp, dist, dist2 } from './utils.js';

const raycaster = new THREE.Raycaster();

function losClear(game, from, to) {
  const dir = to.clone().sub(from);
  const d = dir.length();
  raycaster.set(from, dir.normalize());
  raycaster.far = d - 1.2;
  const hits = raycaster.intersectObjects(game.world.hitMeshes, false);
  return hits.length === 0;
}

export class Enemy {
  constructor(game, x, z, opts = {}) {
    this.game = game;
    this.hp = opts.hp || 60;
    this.maxHp = this.hp;
    this.damage = opts.damage || 8;
    this.fireRate = opts.fireRate || 1.1;
    this.credits = opts.credits || 20;
    this.accuracy = opts.accuracy || 0.14;
    this.speed = opts.speed || 4.4;
    this.range = opts.range || 55;
    this.state = 'idle';
    this.shootTimer = 1 + Math.random();
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = 2;
    this.dead = false;
    this.deathTime = 0;
    this.losTimer = 0;
    this.hasLos = false;
    this.lastHitTime = -99;

    const palette = opts.palette || { torso: 0x1c1f26, head: 0x22262e, limbs: 0x181b21, glow: 0x550000, visor: 0xff2222 };
    this.figure = makeHumanoid(palette);
    this.group = this.figure.group;
    this.group.position.set(x, 0, z);
    game.scene.add(this.group);

    this.gun = makeGunMesh(0x0c0e12);
    this.gun.rotation.y = Math.PI;
    this.gun.position.set(0.32, 1.15, 0.32);
    this.group.add(this.gun);

    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x330000, transparent: true, opacity: 0.8, depthTest: false })
    );
    const barFg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.07),
      new THREE.MeshBasicMaterial({ color: 0xff3344, transparent: true, opacity: 0.95, depthTest: false })
    );
    barBg.position.y = 2.1; barFg.position.y = 2.1;
    barBg.renderOrder = 99; barFg.renderOrder = 100;
    this.group.add(barBg, barFg);
    this.barFg = barFg;
    this.barBg = barBg;
  }

  get pos() { return this.group.position; }

  eyePos() {
    return new THREE.Vector3(this.pos.x, 1.6, this.pos.z);
  }

  takeDamage(n, isHead) {
    if (this.dead) return;
    this.hp -= n;
    this.lastHitTime = this.game.time;
    if (this.state === 'idle') this.alert();
    if (this.hp <= 0) this.die(isHead);
    else this.game.audio.hit();
  }

  alert() {
    if (this.state === 'idle') this.state = 'chase';
    for (const e of this.game.enemies) {
      if (e !== this && !e.dead && e.state === 'idle' &&
          dist2(e.pos.x, e.pos.z, this.pos.x, this.pos.z) < 900) {
        e.state = 'chase';
      }
    }
  }

  die(isHead) {
    this.dead = true;
    this.state = 'dead';
    this.deathTime = this.game.time;
    this.barFg.visible = false;
    this.barBg.visible = false;
    this.game.spawnCreditsPickup(this.pos.x, this.pos.z, this.credits);
    if (Math.random() < 0.4) this.game.spawnAmmoPickup(this.pos.x + 0.8, this.pos.z + 0.6);
    this.game.missions.onEnemyKilled(this);
    this.game.stats.kills++;
    this.game.audio.blip(140, 0.25, 'sawtooth', 0.14, -90);
    if (isHead) this.game.audio.headshot();
  }

  update(dt) {
    if (this.dead) {
      const t = this.game.time - this.deathTime;
      this.group.rotation.x = Math.min(Math.PI / 2, t * 5);
      if (t > 12) {
        this.group.visible = false;
      } else if (t > 9) {
        const fade = 1 - (t - 9) / 3;
        this.group.traverse((o) => {
          if (o.isMesh && o.material && o.material.transparent !== undefined) {
            o.material.transparent = true;
            o.material.opacity = fade;
          }
        });
      }
      return;
    }

    const game = this.game;
    const pp = game.player.pos;
    const d = dist(this.pos.x, this.pos.z, pp.x, pp.z);

    this.losTimer -= dt;
    if (this.losTimer <= 0) {
      this.losTimer = 0.25;
      this.hasLos = d < this.range + 30 && losClear(game, this.eyePos(), new THREE.Vector3(pp.x, 1.4, pp.z));
      if (this.hasLos && this.state === 'idle') this.state = 'chase';
    }

    this.barFg.visible = this.barBg.visible = (this.state !== 'idle' && this.hp < this.maxHp) || this.state === 'attack';
    this.barFg.scale.x = clamp(this.hp / this.maxHp, 0.01, 1);
    this.barFg.position.x = -(1 - clamp(this.hp / this.maxHp, 0.01, 1)) / 2;

    let moving = 0;
    const dirToPlayer = Math.atan2(pp.x - this.pos.x, pp.z - this.pos.z);

    if (this.state === 'idle') {
      this.group.rotation.y = Math.sin(game.time * 0.4 + this.pos.x) * 0.8;
    } else {
      this.group.rotation.y = dirToPlayer;
      if (d > 20 || !this.hasLos) {
        const step = this.speed * dt;
        const nx = this.pos.x + Math.sin(dirToPlayer) * step;
        const nz = this.pos.z + Math.cos(dirToPlayer) * step;
        const test = new THREE.Vector3(nx, 0, nz);
        game.world.resolveCollision(test, 0.5);
        if (!game.world.resolveCollision(new THREE.Vector3(nx, 0, nz), 0.5)) {
          this.pos.x = nx; this.pos.z = nz;
        } else {
          this.pos.x = test.x; this.pos.z = test.z;
        }
        moving = this.speed;
      } else if (this.state === 'chase' && d < 20) {
        this.state = 'attack';
      }
      if (this.state === 'attack') {
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) { this.strafeDir *= -1; this.strafeTimer = 1.5 + Math.random() * 2; }
        const strafeAngle = dirToPlayer + Math.PI / 2 * this.strafeDir;
        const step = this.speed * 0.45 * dt;
        const nx = this.pos.x + Math.sin(strafeAngle) * step;
        const nz = this.pos.z + Math.cos(strafeAngle) * step;
        const test = new THREE.Vector3(nx, 0, nz);
        if (!game.world.resolveCollision(test, 0.5)) { this.pos.x = nx; this.pos.z = nz; }
        moving = this.speed * 0.45;

        this.shootTimer -= dt;
        if (this.shootTimer <= 0 && this.hasLos) {
          this.shootTimer = this.fireRate * (0.7 + Math.random() * 0.6);
          this.shoot(pp, d);
        }
      }
    }

    animateHumanoid(this.figure, game.time + this.pos.x * 0.7, moving, this.state === 'attack' && this.hasLos);

    const cam = game.camera;
    this.barFg.quaternion.copy(cam.quaternion);
    this.barBg.quaternion.copy(cam.quaternion);
  }

  shoot(pp, d) {
    const game = this.game;
    const from = this.eyePos();
    const spread = this.accuracy * (1 + d / 60);
    const aim = new THREE.Vector3(
      pp.x + (Math.random() - 0.5) * spread * d,
      1.35 + (Math.random() - 0.5) * spread * d,
      pp.z + (Math.random() - 0.5) * spread * d
    );
    game.spawnTracer(from, aim, 0xff5544);
    game.audio.gunshot('pistol');
    const hitChance = clamp(0.75 - d / this.range * 0.4 - (game.player.isSprinting ? 0.15 : 0) - (game.player.inCar ? 0.2 : 0), 0.1, 0.85);
    if (Math.random() < hitChance) {
      game.damagePlayer(this.damage);
    }
  }
}

export class Civilian {
  constructor(game, x, z, blockIdx) {
    this.game = game;
    const shirts = [0x3a4a6a, 0x6a3a4a, 0x3a6a55, 0x6a5a3a, 0x4a3a6a, 0x555a66];
    const skin = [0xc8a284, 0x8a6248, 0x6a4a34, 0xd8b090];
    const r = Math.random;
    this.figure = makeHumanoid({
      torso: shirts[Math.floor(r() * shirts.length)],
      head: skin[Math.floor(r() * skin.length)],
      limbs: 0x22262e, glow: 0x001122, visor: 0x224466
    });
    this.group = this.figure.group;
    this.group.position.set(x, 0, z);
    game.scene.add(this.group);
    this.angle = Math.random() * Math.PI * 2;
    this.fleeTimer = 0;
    this.walkTimer = Math.random() * 6;
    this.pauseTimer = 0;
    this.homeX = x; this.homeZ = z;
  }

  get pos() { return this.group.position; }

  scare(x, z) {
    if (this.fleeTimer <= 0) {
      this.fleeTimer = 6;
      this.angle = Math.atan2(this.pos.x - x, this.pos.z - z);
    }
  }

  update(dt) {
    const game = this.game;
    const pp = game.player.pos;
    if (dist2(this.pos.x, this.pos.z, pp.x, pp.z) > 150 * 150) return;
    let speed = 1.1;
    if (this.fleeTimer > 0) {
      this.fleeTimer -= dt;
      speed = 4.2;
    } else {
      this.walkTimer -= dt;
      if (this.walkTimer <= 0) {
        this.walkTimer = 3 + Math.random() * 5;
        this.pauseTimer = Math.random() < 0.4 ? 2 + Math.random() * 3 : 0;
        this.angle += (Math.random() - 0.5) * 2.2;
      }
      if (this.pauseTimer > 0) { this.pauseTimer -= dt; speed = 0; }
    }
    if (speed > 0) {
      const nx = this.pos.x + Math.sin(this.angle) * speed * dt;
      const nz = this.pos.z + Math.cos(this.angle) * speed * dt;
      const test = new THREE.Vector3(nx, 0, nz);
      if (!game.world.resolveCollision(test, 0.4)) {
        this.pos.x = nx; this.pos.z = nz;
      } else {
        this.angle += 2.1;
      }
    }
    this.group.rotation.y = this.angle;
    animateHumanoid(this.figure, game.time * 1.2 + this.homeX, speed, false);
  }
}

export class Pickup {
  constructor(game, x, z, kind, value) {
    this.game = game;
    this.kind = kind;
    this.value = value;
    this.taken = false;
    this.born = game.time;
    const color = kind === 'credits' ? 0xffd257 : 0x00e5ff;
    this.mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6 })
    );
    this.mesh.position.set(x, 0.8, z);
    game.scene.add(this.mesh);
    this.light = new THREE.PointLight(color, 6, 6, 2);
    this.light.position.set(x, 0.9, z);
    game.scene.add(this.light);
  }

  get pos() { return this.mesh.position; }

  update(dt) {
    if (this.taken) return;
    this.mesh.rotation.y += dt * 2.4;
    this.mesh.position.y = 0.8 + Math.sin((this.game.time - this.born) * 3) * 0.12;
    const pp = this.game.player.pos;
    if (dist2(this.pos.x, this.pos.z, pp.x, pp.z) < 6) {
      this.taken = true;
      this.game.scene.remove(this.mesh, this.light);
      if (this.kind === 'credits') {
        this.game.addCredits(this.value);
      } else {
        this.game.player.addAmmoReserve(0.25);
        this.game.ui.toast('AMMO REPLENISHED');
      }
    }
  }
}

export class Rocket {
  constructor(game, from, target) {
    this.game = game;
    const dir = target.clone().sub(from);
    this.vel = dir.normalize().multiplyScalar(38);
    this.life = 3.5;
    this.mesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.9, 6),
      new THREE.MeshStandardMaterial({ color: 0x333844, emissive: 0xff6622, emissiveIntensity: 1.5 })
    );
    this.mesh.position.copy(from);
    this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.vel.clone().normalize());
    game.scene.add(this.mesh);
    this.light = new THREE.PointLight(0xff6622, 14, 12, 2);
    this.mesh.add(this.light);
  }

  update(dt) {
    this.life -= dt;
    this.mesh.position.addScaledVector(this.vel, dt);
    this.vel.y -= 4 * dt;
    const pp = this.game.player.pos;
    const near = dist2(this.mesh.position.x, this.mesh.position.z, pp.x, pp.z) < 4 && this.mesh.position.y < 2.2;
    if (this.life <= 0 || this.mesh.position.y <= 0.25 || near) {
      this.explode();
      return true;
    }
    return false;
  }

  explode() {
    this.game.spawnExplosion(this.mesh.position.clone(), 6.5, 38);
    this.game.scene.remove(this.mesh);
  }
}

export class Boss {
  constructor(game, x, z) {
    this.game = game;
    this.hp = 1600;
    this.maxHp = 1600;
    this.dead = false;
    this.radius = 2.6;
    this.minigunTimer = 2.5;
    this.rocketTimer = 6;
    this.burstTimer = 0;
    this.burstShots = 0;
    this.moveTimer = 0;

    const g = new THREE.Group();
    const armor = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.4, metalness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x14171e, roughness: 0.6, metalness: 0.7 });
    const glow = new THREE.MeshStandardMaterial({ color: 0x110000, emissive: 0xff3300, emissiveIntensity: 1.8 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 4.2), armor);
    chassis.position.y = 2.6;
    const shoulderL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 2.0), dark);
    shoulderL.position.set(-2.2, 3.4, 0);
    const shoulderR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 2.0), dark);
    shoulderR.position.set(2.2, 3.4, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 1.4), dark);
    head.position.set(0, 4.3, -0.4);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.1), glow);
    visor.position.set(0, 4.35, 0.4);
    const gunArm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.6, 8), dark);
    gunArm.rotation.x = Math.PI / 2;
    gunArm.position.set(2.2, 2.9, -1.8);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 1.2), dark);
    rack.position.set(0, 4.0, 1.9);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 1.2), armor);
    legL.position.set(-1.1, 1.2, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 1.2), armor);
    legR.position.set(1.1, 1.2, 0);

    g.add(chassis, shoulderL, shoulderR, head, visor, gunArm, rack, legL, legR);
    g.position.set(x, 0, z);
    this.group = g;
    this.headMesh = head;
    game.scene.add(g);

    this.eyeLight = new THREE.PointLight(0xff3300, 60, 40, 2);
    this.eyeLight.position.set(0, 4.3, 1);
    g.add(this.eyeLight);

    this.legL = legL; this.legR = legR;
    this.walkPhase = 0;
  }

  get pos() { return this.group.position; }

  takeDamage(n, isHead) {
    if (this.dead) return;
    this.hp -= isHead ? n * 2 : n;
    this.game.audio.hit();
    if (isHead) this.game.audio.headshot();
    if (this.hp <= 0) this.die();
  }

  die() {
    this.dead = true;
    const p = this.pos.clone();
    this.game.audio.bossAlarm();
    let i = 0;
    const chain = setInterval(() => {
      i++;
      this.game.spawnExplosion(
        new THREE.Vector3(p.x + (Math.random() - 0.5) * 4, 1 + Math.random() * 3.5, p.z + (Math.random() - 0.5) * 4),
        5, 0
      );
      if (i >= 7) {
        clearInterval(chain);
        this.group.visible = false;
        this.game.spawnExplosion(p.clone().setY(2.5), 14, 0);
        this.game.missions.onBossDead();
      }
    }, 350);
  }

  update(dt) {
    if (this.dead) return;
    const game = this.game;
    const pp = game.player.pos;
    const d = dist(this.pos.x, this.pos.z, pp.x, pp.z);
    const dirTo = Math.atan2(pp.x - this.pos.x, pp.z - this.pos.z);
    this.group.rotation.y = dirTo;

    if (d > 16) {
      const step = 3.4 * dt;
      const test = new THREE.Vector3(
        this.pos.x + Math.sin(dirTo) * step, 0,
        this.pos.z + Math.cos(dirTo) * step);
      if (!game.world.resolveCollision(test, this.radius)) {
        this.pos.x = test.x; this.pos.z = test.z;
      }
      this.walkPhase += dt * 3;
      this.legL.position.z = Math.sin(this.walkPhase) * 0.5;
      this.legR.position.z = -Math.sin(this.walkPhase) * 0.5;
    }

    this.minigunTimer -= dt;
    if (this.minigunTimer <= 0 && d < 55 && losClear(game, new THREE.Vector3(this.pos.x, 3, this.pos.z), new THREE.Vector3(pp.x, 1.4, pp.z))) {
      if (this.burstShots <= 0) {
        this.burstShots = 8;
        this.burstTimer = 0;
      }
      if (this.burstShots > 0) {
        this.burstTimer -= dt;
        if (this.burstTimer <= 0) {
          this.burstTimer = 0.11;
          this.burstShots--;
          if (this.burstShots === 0) this.minigunTimer = 2.8 + Math.random() * 1.5;
          const from = new THREE.Vector3(this.pos.x + Math.sin(dirTo) * 2.5, 2.9, this.pos.z + Math.cos(dirTo) * 2.5);
          const spread = 0.09 * d;
          const aim = new THREE.Vector3(
            pp.x + (Math.random() - 0.5) * spread, 1.3 + (Math.random() - 0.5) * spread,
            pp.z + (Math.random() - 0.5) * spread);
          game.spawnTracer(from, aim, 0xffaa33);
          game.audio.gunshot('smg');
          if (Math.random() < clamp(0.55 - d / 200, 0.12, 0.5)) game.damagePlayer(5);
        }
      }
    }

    this.rocketTimer -= dt;
    if (this.rocketTimer <= 0 && d > 10) {
      this.rocketTimer = 6.5 + Math.random() * 3;
      const from = new THREE.Vector3(this.pos.x, 4.2, this.pos.z);
      for (let i = 0; i < 3; i++) {
        const target = new THREE.Vector3(
          pp.x + (Math.random() - 0.5) * 8, 0,
          pp.z + (Math.random() - 0.5) * 8);
        setTimeout(() => {
          if (!this.dead && game.state === 'playing') {
            game.projectiles.push(new Rocket(game, from, target));
            game.audio.gunshot('dmr');
          }
        }, i * 260);
      }
    }
  }
}

export function alertCivilians(game, x, z, radius = 30) {
  for (const c of game.civilians) {
    if (dist2(c.pos.x, c.pos.z, x, z) < radius * radius) c.scare(x, z);
  }
}
