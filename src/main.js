import * as THREE from 'three';
import { World, LOCATIONS } from './world.js';
import { Player } from './player.js';
import { Car } from './vehicles.js';
import { Enemy, Civilian, Pickup, Boss, alertCivilians } from './npc.js';
import { Missions } from './missions.js';
import { UI } from './ui.js';
import { AudioSys } from './audio.js';
import { hasSave, loadSave, writeSave, clearSave } from './save.js';
import { SHARDS } from './lore.js';
import { dist2, clamp } from './utils.js';

export class Game {
  constructor() {
    this.state = 'menu';
    this.time = 0;
    this.credits = 0;
    this.enemies = [];
    this.civilians = [];
    this.traffic = [];
    this.pickups = [];
    this.projectiles = [];
    this.tracers = [];
    this.impacts = [];
    this.explosions = [];
    this.shards = [];
    this.shardsFound = new Set();
    this.codexUnlocked = new Set(['city', 'blackline', 'axiom', 'marrow']);
    this.stats = { kills: 0, deaths: 0, creditsEarned: 0 };
    this.shake = 0;
    this.cheatGod = false;
    this.BossCtor = Boss;
    this.boss = null;

    this.initRenderer();
    if (window.bootProgress) window.bootProgress('raising the skyline…');
    this.audio = new AudioSys();
    this.world = new World(this.scene);
    if (window.bootProgress) window.bootProgress('letting the city breathe…');
    this.player = new Player(this);
    this.missions = new Missions(this);
    this.ui = new UI(this);
    this.input = { forward: false, back: false, left: false, right: false, sprint: false, jump: false, aim: false, fireHeld: false, firePressed: false };
    this.keys = new Set();
    this.fHeld = false;
    this.ePressed = false;

    this.spawnTraffic();
    this.spawnCivilians();
    this.createShards();
    this.world.interactables.push({
      id: 'kiosk', x: LOCATIONS.kiosk.x, z: LOCATIONS.kiosk.z, r: 3,
      label: 'Use street kiosk', kind: 'shop'
    });

    if (hasSave()) this.ui.continueBtn.classList.remove('hidden');

    this.bindEvents();
    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initRenderer() {
    if (window.bootProgress) window.bootProgress('waking the renderer…');
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.showFatal('GRAPHICS CONTEXT LOST — your GPU dropped WebGL mid-frame. Reload the page; if it keeps happening, enable hardware acceleration in your browser settings or try Chrome/Edge.');
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    document.body.appendChild(this.renderer.domElement);
    this.renderer.domElement.id = 'game-canvas';

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 1200);
    this.camera.position.set(120, 90, 160);
  }

  bindEvents() {
    const canvas = this.renderer.domElement;
    document.addEventListener('keydown', (e) => this.onKeyDown(e));
    document.addEventListener('keyup', (e) => this.onKeyUp(e));
    document.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing') return;
      if (e.button === 0) {
        this.input.fireHeld = true;
        this.input.firePressed = true;
      }
      if (e.button === 2) this.input.aim = true;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.input.fireHeld = false;
      if (e.button === 2) this.input.aim = false;
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (this.state !== 'playing' || document.pointerLockElement !== canvas) return;
      const sens = 0.0021 * (this.player.aiming ? 0.6 : 1);
      this.player.yaw -= e.movementX * sens;
      this.player.pitch = clamp(this.player.pitch - e.movementY * sens, -1.15, 0.6);
    });
    canvas.addEventListener('click', () => {
      this.audio.init();
      this.audio.resume();
      if (this.state === 'playing' && document.pointerLockElement !== canvas) {
        canvas.requestPointerLock();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== canvas && this.state === 'playing') {
        this.pause();
      }
    });
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.ui.newGameBtn.onclick = () => { this.audio.init(); this.startNewGame(); };
    this.ui.continueBtn.onclick = () => { this.audio.init(); this.continueGame(); };
    this.ui.controlsBtn.onclick = () => { this.audio.uiClick(); this.ui.show('controlsMenu'); };
    this.ui.controlsBackBtn.onclick = () => { this.audio.uiClick(); this.ui.show(this.state === 'paused' ? 'pauseMenu' : 'mainMenu'); };
    this.ui.codexBtn.onclick = () => { this.audio.uiClick(); this.ui.openCodex(); };
    this.ui.codexBackBtn.onclick = () => { this.audio.uiClick(); this.ui.show(this.state === 'paused' ? 'pauseMenu' : 'mainMenu'); };
    this.ui.pauseCodexBtn.onclick = () => { this.audio.uiClick(); this.ui.openCodex(); };
    this.ui.resumeBtn.onclick = () => this.resume();
    this.ui.saveBtn.onclick = () => { this.saveGame(); this.ui.toast('SAVED'); };
    this.ui.quitBtn.onclick = () => this.quitToMenu();
    this.ui.respawnBtn.onclick = () => this.respawn();
    this.ui.freeRoamBtn.onclick = () => this.freeRoam();
    this.ui.shopCloseBtn.onclick = () => this.closeShop();
  }

  onKeyDown(e) {
    if (e.code === 'Tab') e.preventDefault();
    this.keys.add(e.code);
    if (this.state !== 'playing') return;
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': this.input.forward = true; break;
      case 'KeyS': case 'ArrowDown': this.input.back = true; break;
      case 'KeyA': case 'ArrowLeft': this.input.left = true; break;
      case 'KeyD': case 'ArrowRight': this.input.right = true; break;
      case 'ShiftLeft': case 'ShiftRight': this.input.sprint = true; break;
      case 'Space': this.input.jump = true; break;
      case 'KeyR': this.player.startReload(); break;
      case 'Digit1': this.player.switchTo('k5'); break;
      case 'Digit2': this.player.switchTo('vespa'); break;
      case 'Digit3': this.player.switchTo('havoc'); break;
      case 'Digit4': this.player.switchTo('lance'); break;
      case 'KeyF': this.fHeld = true; break;
      case 'KeyE': this.ePressed = true; break;
    }
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': this.input.forward = false; break;
      case 'KeyS': case 'ArrowDown': this.input.back = false; break;
      case 'KeyA': case 'ArrowLeft': this.input.left = false; break;
      case 'KeyD': case 'ArrowRight': this.input.right = false; break;
      case 'ShiftLeft': case 'ShiftRight': this.input.sprint = false; break;
      case 'KeyF': this.fHeld = false; break;
    }
  }

  spawnTraffic() {
    const roads = [];
    for (let i = 0; i <= 8; i++) roads.push(-328 + i * 82);
    for (let n = 0; n < 16; n++) {
      const alongX = Math.random() < 0.5;
      const road = roads[Math.floor(Math.random() * roads.length)];
      const lane = Math.random() < 0.5 ? -5.6 : 5.6;
      const t = (Math.random() * 2 - 1) * 300;
      let x, z, heading;
      if (alongX) {
        x = road + lane; z = t;
        heading = lane < 0 ? Math.PI : 0;
      } else {
        x = t; z = road + lane;
        heading = lane < 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      this.traffic.push(new Car(this, x, z, heading, [0x8a1020, 0x10355a, 0x2a2a30, 0x1d5c46, 0x555a66][n % 5], 'traffic'));
    }
    for (const p of this.world.parkedCars) {
      this.traffic.push(new Car(this, p.x, p.z, p.heading, p.color, 'parked'));
    }
  }

  spawnCivilians() {
    for (let n = 0; n < 34; n++) {
      const i = Math.floor(Math.random() * 8), j = Math.floor(Math.random() * 8);
      const cx = -328 + i * 82 + 41, cz = -328 + j * 82 + 41;
      const side = Math.floor(Math.random() * 4);
      const off = 34;
      let x = cx + (Math.random() - 0.5) * 60;
      let z = cz + (Math.random() - 0.5) * 60;
      if (side === 0) z = cz - off;
      else if (side === 1) z = cz + off;
      else if (side === 2) x = cx - off;
      else x = cx + off;
      this.civilians.push(new Civilian(this, x, z, i * 8 + j));
    }
  }

  createShards() {
    for (const def of SHARDS) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.5, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x101418, emissive: 0xb44cff, emissiveIntensity: 1.4 })
      );
      mesh.position.set(def.x, 1.1, def.z);
      mesh.rotation.y = Math.random() * Math.PI;
      this.scene.add(mesh);
      this.shards.push({ def, mesh });
    }
  }

  startNewGame() {
    clearSave();
    this.beginPlay(null);
  }

  continueGame() {
    const save = loadSave();
    if (!save) { this.startNewGame(); return; }
    this.beginPlay(save);
  }

  beginPlay(save) {
    this.state = 'playing';
    this.ui.show(null);
    this.ui.setHudVisible(true);
    this.player.pos.set(LOCATIONS.start.x, 0, LOCATIONS.start.z);
    this.player.yaw = Math.PI;
    this.renderer.domElement.requestPointerLock();
    if (save) {
      this.applySave(save);
      this.ui.toast('SAVE LOADED — WELCOME BACK TO VANTA');
    } else {
      this.missions.startGameplay();
      this.saveGame();
    }
  }

  applySave(save) {
    this.credits = save.credits || 0;
    this.stats = save.stats || this.stats;
    this.shardsFound = new Set(save.shards || []);
    this.codexUnlocked = new Set(save.codex || ['city', 'blackline', 'axiom', 'marrow']);
    for (const s of this.shards) {
      if (this.shardsFound.has(s.def.id)) {
        s.mesh.visible = false;
        s.collected = true;
      }
    }
    this.player.deserialize(save.player);
    if (save.missionsCompleted > 0) {
      this.missions.restoreProgress(save.missionsCompleted);
    } else {
      this.missions.startGameplay();
    }
  }

  saveGame() {
    const data = {
      credits: this.credits,
      stats: this.stats,
      shards: [...this.shardsFound],
      codex: [...this.codexUnlocked],
      missionsCompleted: this.missions.current + (this.missions.active ? 0 : 1),
      player: this.player.serialize()
    };
    writeSave(data);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.show('pauseMenu');
    this.ui.setHudVisible(false);
  }

  resume() {
    this.state = 'playing';
    this.ui.show(null);
    this.ui.setHudVisible(true);
    this.renderer.domElement.requestPointerLock();
  }

  quitToMenu() {
    this.saveGame();
    this.state = 'menu';
    this.ui.show('mainMenu');
    this.ui.setHudVisible(false);
    this.audio.engineStop();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  playerDied() {
    if (this.state !== 'playing') return;
    this.state = 'dead';
    this.stats.deaths++;
    this.ui.show('deathScreen');
    this.ui.setHudVisible(false);
    this.audio.explosion();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  respawn() {
    this.state = 'playing';
    this.ui.show(null);
    this.ui.setHudVisible(true);
    this.player.health = this.player.maxHealth;
    this.player.inCar = null;
    this.audio.engineStop();
    for (const e of this.enemies) {
      if (!e.dead && dist2(e.pos.x, e.pos.z, this.player.pos.x, this.player.pos.z) < 2500) {
        e.hp = 0; e.dead = true; e.state = 'dead'; e.deathTime = this.time - 20;
      }
    }
    if (this.boss && !this.boss.dead) {
      this.boss.pos.x = LOCATIONS.bossSpawn.x;
      this.boss.pos.z = LOCATIONS.bossSpawn.z;
    }
    this.renderer.domElement.requestPointerLock();
  }

  dialogue(lines, cb) {
    const prevState = this.state;
    this.state = 'dialogue';
    this.input.fireHeld = false;
    this.ui.showDialogue(lines, () => {
      this.state = prevState === 'dialogue' ? 'playing' : prevState;
      if (cb) cb();
    });
  }

  addCredits(n) {
    this.credits += n;
    this.stats.creditsEarned += n;
    this.audio.cash();
  }

  buyItem(item) {
    const price = item.price !== undefined ? item.price : 0;
    if (this.credits < price) { this.audio.deny(); return false; }
    if (item.kind === 'weapon') {
      if (this.player.owned.has(item.id)) return false;
      this.player.giveWeapon(item.id);
    } else if (item.kind === 'upgrade') {
      if (item.id === 'weave' && this.player.weave) return false;
      if (item.id === 'mags' && this.player.magsExtended) return false;
      this.player.applyUpgrade(item.id);
    } else if (item.kind === 'supply') {
      if (item.id === 'ammo') this.player.addAmmoReserve(1);
      if (item.id === 'medkit') this.player.healFull();
    }
    this.credits -= price;
    this.ui.toast('PURCHASED');
    return true;
  }

  openShop() {
    this.state = 'shop';
    this.ui.openShop();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  closeShop() {
    this.state = 'playing';
    this.ui.show(null);
    this.ui.setHudVisible(true);
    this.renderer.domElement.requestPointerLock();
  }

  onMissionComplete(missionId) {
    const unlocks = {
      m1: ['couriers', 'lattice'],
      m2: ['juno'],
      m4: ['warden']
    };
    if (unlocks[missionId]) {
      for (const u of unlocks[missionId]) this.codexUnlocked.add(u);
      this.ui.toast('CODEX UPDATED');
    }
    this.saveGame();
    if (missionId === 'm5') {
      setTimeout(() => this.showEnding(), 2500);
    }
  }

  showEnding() {
    this.state = 'ended';
    this.ui.show('endingScreen');
    this.ui.setHudVisible(false);
    const s = this.stats;
    const mins = Math.floor(this.time / 60);
    this.ui.endingStats.innerHTML = `
      <div>The Blackline record is on the old band. Eleven million listeners.</div><br>
      <div>MISSIONS — ${this.missions.current + 1}/6</div>
      <div>KILLS — ${s.kills}</div>
      <div>LINE DEATHS — ${s.deaths}</div>
      <div>CREDITS EARNED — ${s.creditsEarned} ¢</div>
      <div>SHARDS — ${this.shardsFound.size}/8</div>
      <div>TIME IN VANTA — ${mins} min</div>`;
    clearSave();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  freeRoam() {
    this.state = 'playing';
    this.ui.show(null);
    this.ui.setHudVisible(true);
    this.ui.toast('VANTA IS YOURS. THE QUIET IS OUT THERE.');
    this.renderer.domElement.requestPointerLock();
  }

  spawnEnemy(x, z, opts) {
    const e = new Enemy(this, x, z, opts || {});
    this.enemies.push(e);
    return e;
  }

  damageEnemy(e, dmg, head) {
    e.takeDamage(dmg, head);
    this.ui.hitmarkerFlash(head);
  }

  alertEnemiesAt(x, z, r) {
    for (const e of this.enemies) {
      if (!e.dead && e.state === 'idle' && dist2(e.pos.x, e.pos.z, x, z) < r * r) e.state = 'chase';
    }
    alertCivilians(this, x, z, r);
  }

  spawnTracer(from, to, color) {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ obj: line, life: 0.09 });
  }

  spawnImpact(point) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffcc88 })
    );
    mesh.position.copy(point);
    this.scene.add(mesh);
    this.impacts.push({ obj: mesh, life: 0.18 });
  }

  spawnCreditsPickup(x, z, value) {
    this.pickups.push(new Pickup(this, x, z, 'credits', value));
  }

  spawnAmmoPickup(x, z) {
    this.pickups.push(new Pickup(this, x, z, 'ammo', 0));
  }

  spawnExplosion(pos, radius, damage = 0) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.95 })
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const light = new THREE.PointLight(0xff8830, 200, radius * 6, 2);
    light.position.copy(pos);
    this.scene.add(light);
    this.explosions.push({ obj: mesh, light, life: 0.5, max: radius });
    this.audio.explosion();
    this.cameraShake(Math.min(1, radius / 10));
    if (damage > 0) {
      const d2 = dist2(this.player.pos.x, this.player.pos.z, pos.x, pos.z);
      if (d2 < (radius * 1.5) ** 2 && Math.abs(this.player.pos.y - pos.y) < radius) {
        this.damagePlayer(Math.round(damage * (1 - Math.sqrt(d2) / (radius * 1.5))));
      }
    }
  }

  damagePlayer(n) {
    if (n > 0) this.player.damage(n);
  }

  cameraShake(amount) {
    this.shake = Math.max(this.shake, amount);
  }

  exitVehicle(forced) {
    const car = this.player.inCar;
    if (!car) return;
    car.exit();
    this.player.inCar = null;
    if (!forced) {
      const side = new THREE.Vector3(Math.cos(car.heading), 0, -Math.sin(car.heading)).multiplyScalar(-2.4);
      this.player.pos.copy(car.pos).add(side);
      this.player.pos.y = 0;
      this.world.resolveCollision(this.player.pos, 0.45);
    }
  }

  showFatal(msg) {
    let boot = document.getElementById('boot');
    if (!boot) {
      boot = document.createElement('div');
      boot.id = 'boot';
      boot.innerHTML = '<div class="boot-title">VANTA</div><div id="boot-msg"></div>';
      document.body.appendChild(boot);
    }
    const m = document.getElementById('boot-msg');
    if (m) {
      m.textContent = msg;
      m.style.color = '#ff3344';
    }
  }

  handleInteractions(dt) {
    const p = this.player;
    if (p.inCar) {
      this.ui.showInteract('[E] leave vehicle');
      if (this.ePressed) this.exitVehicle(false);
      this.ePressed = false;
      return;
    }

    let best = null, bestD = 1e9;
    for (const it of this.world.interactables) {
      const d2 = dist2(p.pos.x, p.pos.z, it.x, it.z);
      if (d2 < it.r * it.r && d2 < bestD) {
        best = it; bestD = d2;
      }
    }
    let bestCar = null, carD = 1e9;
    for (const c of this.traffic) {
      if (c.mode === 'wreck' || c.exploded) continue;
      const d2 = dist2(p.pos.x, p.pos.z, c.pos.x, c.pos.z);
      if (d2 < 12.25 && d2 < carD) { bestCar = c; carD = d2; }
    }

    if (this.missions.hackTarget) {
      this.ui.showInteract('[HOLD F] ' + (this.missions.stage ? this.missions.stage.label : 'HACKING'));
      if (this.fHeld) {
        this.missions.tickHack(dt);
      } else {
        this.missions.cancelHack();
      }
      this.ePressed = false;
      return;
    }

    if (best) {
      const verb = best.kind === 'hack' ? '[HOLD F]' : '[F]';
      this.ui.showInteract(`${verb} ${best.label}`);
      if (best.kind === 'hack') {
        if (this.fHeld) this.missions.beginHack(best);
      } else if (best.kind === 'shop') {
        if (this.fHeld) { this.fHeld = false; this.openShop(); }
      } else if (best.kind === 'use' || best.kind === 'mission') {
        if (this.fHeld) {
          this.fHeld = false;
          this.missions.onInteract(best.id);
          if (best.id === 'kiosk') this.openShop();
        }
      }
      this.ePressed = false;
      return;
    }

    if (bestCar) {
      this.ui.showInteract('[E] enter vehicle');
      if (this.ePressed) {
        bestCar.enter();
        p.inCar = bestCar;
        p.group.visible = false;
        this.missions.onEnterVehicle && this.missions.onEnterVehicle();
      }
      this.ePressed = false;
      return;
    }

    this.ui.showInteract(null);
    this.ePressed = false;
  }

  updateShards(dt) {
    for (const s of this.shards) {
      if (s.collected) continue;
      s.mesh.rotation.y += dt * 1.5;
      s.mesh.position.y = 1.1 + Math.sin(this.time * 2 + s.def.x) * 0.15;
      const d2 = dist2(this.player.pos.x, this.player.pos.z, s.mesh.position.x, s.mesh.position.z);
      if (d2 < 4 && this.player.pos.y < 2) {
        s.collected = true;
        s.mesh.visible = false;
        this.shardsFound.add(s.def.id);
        this.audio.pickup();
        this.ui.toast('DATA SHARD — ' + s.def.title, 4200);
        if (this.shardsFound.size === 1) {
          this.dialogue([{ who: 'KESS', text: 'An old data shard. Some things the Lattice never got to rewrite.' }], null);
        }
      }
    }
  }

  updateEffects(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      t.obj.material.opacity = Math.max(0, t.life / 0.09);
      if (t.life <= 0) {
        this.scene.remove(t.obj);
        t.obj.geometry.dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const im = this.impacts[i];
      im.life -= dt;
      im.obj.scale.setScalar(1 + (0.18 - im.life) * 8);
      if (im.life <= 0) {
        this.scene.remove(im.obj);
        this.impacts.splice(i, 1);
      }
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.life -= dt;
      const f = 1 - ex.life / 0.5;
      ex.obj.scale.setScalar(0.5 + f * ex.max);
      ex.obj.material.opacity = 0.95 * (1 - f);
      ex.light.intensity = 200 * (1 - f);
      if (ex.life <= 0) {
        this.scene.remove(ex.obj, ex.light);
        this.explosions.splice(i, 1);
      }
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].update(dt)) this.projectiles.splice(i, 1);
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.update(dt);
      if (pk.taken) this.pickups.splice(i, 1);
    }
  }

  animate() {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.state === 'menu') {
      this.menuT = (this.menuT || 0) + dt;
      const t = this.menuT * 0.06;
      this.camera.position.set(Math.cos(t) * 210, 110 + Math.sin(t * 0.7) * 25, Math.sin(t) * 210);
      this.camera.lookAt(-41, 60, -41);
      for (const c of this.traffic) c.update(dt, {});
      this.world.update(dt, this.camera.position, this.menuT);
      this.renderer.render(this.scene, this.camera);
      this.clearBoot();
      return;
    }

    if (this.state === 'playing' || this.state === 'dialogue') {
      const simDt = this.state === 'playing' ? dt : 0;
      if (this.state === 'playing') this.time += dt;

      if (this.state === 'playing') {
        this.player.update(simDt, this.input);
        this.handleInteractions(simDt);
        this.missions.update(simDt);
        this.updateShards(simDt);
      }

      for (const c of this.traffic) c.update(simDt || dt * 0.2, {});
      for (const e of this.enemies) e.update(simDt);
      if (this.boss) this.boss.update(simDt);
      for (const civ of this.civilians) civ.update(simDt);
      this.updateEffects(dt);
      this.world.update(dt, this.camera.position, this.time);

      if (this.shake > 0) {
        this.shake = Math.max(0, this.shake - dt * 2.2);
        this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.7;
        this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.5;
        this.camera.position.z += (Math.random() - 0.5) * this.shake * 0.7;
      }

      this.ui.updateHUD();
      this.ui.drawMinimap();
    }

    this.renderer.render(this.scene, this.camera);
    this.clearBoot();
  }

  clearBoot() {
    if (this._firstFrameDone) return;
    this._firstFrameDone = true;
    const boot = document.getElementById('boot');
    if (boot) boot.remove();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const bootMsg = document.getElementById('boot-msg');
  try {
    window.game = new Game();
  } catch (err) {
    console.error(err);
    if (bootMsg) {
      bootMsg.textContent = 'FAILED TO START — ' + (err && err.message ? err.message : err);
      bootMsg.style.color = '#ff3344';
    }
  }
});
