import * as THREE from 'three';
import { makeCarMesh } from './figures.js';
import { clamp } from './utils.js';
import { HALF } from './world.js';

export class Car {
  constructor(game, x, z, heading, color, mode = 'parked') {
    this.game = game;
    this.mode = mode;
    this.hp = 100;
    this.maxSpeed = 34;
    this.accel = 16;
    this.brake = 30;
    this.speed = 0;
    this.steerAngle = 0;
    this.heading = heading;
    this.radius = 2.2;
    this.driver = null;
    this.exploded = false;

    this.mesh = makeCarMesh(color, game.world.rng);
    this.group = this.mesh.group;
    this.group.position.set(x, 0, z);
    this.group.rotation.y = heading;
    game.scene.add(this.group);

    this.headlightL = new THREE.SpotLight(0xfff2cc, 0, 60, 0.5, 0.5, 1.5);
    this.headlightR = new THREE.SpotLight(0xfff2cc, 0, 60, 0.5, 0.5, 1.5);
    this.aimL = new THREE.Object3D();
    this.aimR = new THREE.Object3D();
    this.aimL.position.set(-0.6, 0, -30);
    this.aimR.position.set(0.6, 0, -30);
    this.group.add(this.aimL, this.aimR);
    this.headlightL.target = this.aimL;
    this.headlightR.target = this.aimR;
    this.group.add(this.headlightL, this.headlightR);
    this.headlightL.position.set(-0.6, 0.7, -2.1);
    this.headlightR.position.set(0.6, 0.7, -2.1);
    this.headlightL.visible = false;
    this.headlightR.visible = false;

    if (mode === 'traffic') {
      const alongX = Math.abs(Math.sin(heading)) < 0.5 ? false : true;
      this.axis = Math.abs(Math.cos(heading)) < 0.5 ? 'x' : 'z';
      void alongX;
      this.dir = this.axis === 'x'
        ? (Math.cos(heading) > 0 ? 1 : -1)
        : (Math.sin(heading) > 0 ? 1 : -1);
      this.cruise = 10 + Math.random() * 6;
      this.speed = this.cruise;
    }
  }

  get pos() { return this.group.position; }

  enter() {
    this.mode = 'player';
    this.driver = 'kess';
    this.headlightL.visible = true;
    this.headlightR.visible = true;
    this.headlightL.intensity = 130;
    this.headlightR.intensity = 130;
    this.game.audio.engineStart();
  }

  exit() {
    this.mode = 'parked';
    this.driver = null;
    this.speed *= 0;
    this.headlightL.visible = false;
    this.headlightR.visible = false;
    this.headlightL.intensity = 0;
    this.headlightR.intensity = 0;
    this.game.audio.engineStop();
  }

  update(dt, input) {
    if (this.exploded) return;

    if (this.mode === 'player') {
      let throttle = 0;
      if (input.forward) throttle += 1;
      if (input.back) throttle -= 1;
      let steer = 0;
      if (input.left) steer += 1;
      if (input.right) steer -= 1;

      if (throttle > 0) this.speed += this.accel * dt;
      else if (throttle < 0) this.speed -= (this.speed > 0.5 ? this.brake : this.accel * 0.6) * dt;
      else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 6 * dt);
      this.speed = clamp(this.speed, -12, this.maxSpeed);

      const steerPower = 1.7 * clamp(Math.abs(this.speed) / 10, 0, 1) * (this.speed < 0 ? -1 : 1);
      this.heading += steer * steerPower * dt;
      this.game.audio.engineUpdate(this.speed, throttle);
    } else if (this.mode === 'traffic') {
      this.speed = this.cruise;
    } else {
      this.speed = 0;
    }

    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    if (this.speed !== 0) {
      this.group.position.addScaledVector(forward, this.speed * dt);
    }

    if (this.mode === 'traffic') {
      const B = HALF - 6;
      if (this.axis === 'x') {
        if (this.group.position.x > B) this.group.position.x = -B;
        if (this.group.position.x < -B) this.group.position.x = B;
      } else {
        if (this.group.position.z > B) this.group.position.z = -B;
        if (this.group.position.z < -B) this.group.position.z = B;
      }
    }

    if (this.mode === 'player' || this.mode === 'traffic') {
      const before = this.group.position.clone();
      const hit = this.game.world.resolveCollision(this.group.position, this.radius);
      if (hit) {
        const impact = Math.abs(this.speed);
        if (this.mode === 'player') {
          this.speed *= -0.3;
          if (impact > 14) {
            this.hp -= (impact - 12) * 2.2;
            this.game.audio.explosion();
            this.game.cameraShake(0.4);
            this.game.damagePlayer(Math.floor((impact - 14) * 0.8));
          } else if (impact > 4) {
            this.game.audio.blip(90, 0.12, 'square', 0.2, -40);
          }
        } else {
          this.speed = 0;
          this.group.position.copy(before);
          this.cruise = 0;
        }
      }
    }

    for (const other of this.game.traffic) {
      if (other === this || other.exploded) continue;
      const dx = this.group.position.x - other.group.position.x;
      const dz = this.group.position.z - other.group.position.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 16 && d2 > 0.001) {
        const d = Math.sqrt(d2);
        const push = (4 - d) / 2;
        other.group.position.x += (dx / d) * push;
        other.group.position.z += (dz / d) * push;
        if (this.mode === 'player') this.speed *= 0.9;
      }
    }

    this.group.rotation.y = this.heading;
    const wheelSpin = this.speed * dt * 2.6;
    for (const w of this.mesh.wheels) {
      w.rotation.x -= wheelSpin;
    }

    if (this.hp <= 0 && !this.exploded) {
      this.explode();
    }
  }

  explode() {
    this.exploded = true;
    this.game.spawnExplosion(this.group.position.clone(), 9);
    if (this.mode === 'player') {
      this.game.exitVehicle(true);
      this.game.damagePlayer(45);
    }
    this.group.traverse((o) => {
      if (o.isMesh && o.material && o.material.emissive) {
        o.material = o.material.clone();
        o.material.emissive.setHex(0x111111);
        o.material.emissiveIntensity = 0;
      }
    });
    this.mode = 'wreck';
    this.game.audio.engineStop();
  }
}
