import * as THREE from 'three';
import { makeHumanoid } from './figures.js';
import { dist, dist2, rand } from './utils.js';
import { LOCATIONS } from './world.js';
import { DIALOGUE } from './lore.js';

function makeLabel(text, color = '#00e5ff') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(5,8,14,0.75)';
  ctx.fillRect(0, 0, 256, 64);
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set(2.4, 0.6, 1);
  sprite.renderOrder = 101;
  return sprite;
}

const M0_DONE_LINES = [
  { who: 'MARROW', text: 'You made it. Sit, eat, look unemployed. First job pays two-fifty and all it costs is your night.' },
  { who: 'KESS', text: 'They always cost more than the rate card says, Marrow.' },
  { who: 'MARROW', text: 'That\'s why I pay cash. No seals, no records, no interest. Eat. Then we talk about Sinkhole.' }
];

export class Missions {
  constructor(game) {
    this.game = game;
    this.current = -1;
    this.stageIdx = -1;
    this.stage = null;
    this.stageState = {};
    this.active = false;
    this.spawnedThisWave = 0;
    this.waveKillTarget = 0;
    this.dynamicInteractables = [];
    this.npcs = {};
    this.beacon = null;
    this.hackTarget = null;
    this.hackProgress = 0;
    this.stageCompleteAt = -1;
    this.boss = null;
    this.minionTimer = 0;

    this.definitions = [
      {
        id: 'm0', title: 'COLD BOOT', reward: 150,
        stages: [
          { type: 'dialogue', lines: DIALOGUE.intro },
          { type: 'goto', x: LOCATIONS.stash.x, z: LOCATIONS.stash.z, r: 3.5, label: 'Reach your stash under the overpass' },
          { type: 'interact', id: 'stash', x: LOCATIONS.stash.x, z: LOCATIONS.stash.z, r: 2.6, label: 'Open stash', objective: 'Open your stash', grant: 'k5',
            toast: 'K5 TOKAREV ACQUIRED' },
          { type: 'goto', x: LOCATIONS.noodleBar.x, z: LOCATIONS.noodleBar.z, r: 4, label: 'Meet Marrow at the Lantern Quay noodle bar' },
          { type: 'talk', npcId: 'marrow', npcName: 'MARROW', x: LOCATIONS.noodleBar.x, z: LOCATIONS.noodleBar.z, lines: M0_DONE_LINES }
        ]
      },
      {
        id: 'm1', title: 'STATIC FEEDS', reward: 250,
        stages: [
          { type: 'dialogue', lines: DIALOGUE.m1_brief },
          { type: 'goto', x: LOCATIONS.relay.x, z: LOCATIONS.relay.z, r: 4, label: 'Reach the Sinkhole relay station' },
          { type: 'hack', x: LOCATIONS.relay.x, z: LOCATIONS.relay.z, duration: 5, label: 'Install Marrow\'s tap', objective: 'Install the tap on the relay' },
          { type: 'survive', duration: 50, count: 12, maxAlive: 5, spawn: { x: LOCATIONS.relay.x, z: LOCATIONS.relay.z, spread: 26 },
            opts: { hp: 50, damage: 7, credits: 22 }, objective: 'Hold the line — keep the tap connected' },
          { type: 'dialogue', lines: DIALOGUE.m1_done }
        ]
      },
      {
        id: 'm2', title: 'DEAD PIXEL', reward: 350,
        stages: [
          { type: 'dialogue', lines: DIALOGUE.m2_brief },
          { type: 'goto', x: LOCATIONS.club.x, z: LOCATIONS.club.z, r: 4.5, label: 'Get to the Dead Channel in the Rows' },
          { type: 'talk', npcId: 'juno', npcName: 'JUNO', x: LOCATIONS.club.x, z: LOCATIONS.club.z, lines: DIALOGUE.m2_shard,
            after: () => this.spawnWave(LOCATIONS.club.x, LOCATIONS.club.z, 22, 6, { hp: 55, damage: 8, credits: 25 }) },
          { type: 'killwave', target: 6, objective: 'Lose the corpsec squad' },
          { type: 'goto', x: LOCATIONS.courierDrop.x, z: LOCATIONS.courierDrop.z, r: 4, label: 'Reach the old courier lockers' },
          { type: 'interact', id: 'lockers', x: LOCATIONS.courierDrop.x, z: LOCATIONS.courierDrop.z, r: 2.6, label: 'Open locker 7', objective: 'Open locker 7',
            toast: 'MANIFEST SHARD ACQUIRED' },
          { type: 'goto', x: LOCATIONS.club.x, z: LOCATIONS.club.z, r: 4.5, label: 'Bring the shard back to Juno' },
          { type: 'talk', npcId: 'juno', npcName: 'JUNO', x: LOCATIONS.club.x, z: LOCATIONS.club.z, lines: DIALOGUE.m2_done }
        ]
      },
      {
        id: 'm3', title: 'CHROME RAIN', reward: 450,
        stages: [
          { type: 'dialogue', lines: DIALOGUE.m3_brief },
          { type: 'enterVehicle', objective: 'Steal a car' },
          { type: 'driveTo', x: LOCATIONS.docksGate.x, z: LOCATIONS.docksGate.z, r: 14, label: 'Drive to the harbor depot', objective: 'Drive to the harbor depot' },
          { type: 'hack', x: LOCATIONS.dockTerminalA.x, z: LOCATIONS.dockTerminalA.z, duration: 4, label: 'Cut anchor relay 1', objective: 'Cut the Warden\'s anchor relay 1' },
          { type: 'hack', x: LOCATIONS.dockTerminalB.x, z: LOCATIONS.dockTerminalB.z, duration: 4, label: 'Cut anchor relay 2', objective: 'Cut the Warden\'s anchor relay 2',
            after: () => this.spawnWave(LOCATIONS.docksGate.x, LOCATIONS.docksGate.z, 24, 7, { hp: 60, damage: 9, credits: 28 }) },
          { type: 'killwave', target: 7, objective: 'Break out of the depot' },
          { type: 'flee', from: LOCATIONS.docksGate, dist: 170, timer: 100, objective: 'Get clear of the Warden\'s reach — drive!' }
        ]
      },
      {
        id: 'm4', title: 'GHOST PROTOCOL', reward: 600,
        stages: [
          { type: 'dialogue', lines: DIALOGUE.m4_brief },
          { type: 'goto', x: LOCATIONS.spirePlaza.x, z: LOCATIONS.spirePlaza.z, r: 10, label: 'Reach the Axiom spire plaza' },
          { type: 'hack', x: -41, z: -3, duration: 4, label: 'Hack anchor relay 1', objective: 'Hack anchor relay 1/3',
            after: () => this.spawnWave(-41, -3, 18, 4, { hp: 70, damage: 9, credits: 30 }) },
          { type: 'killwave', target: 4, objective: 'Drop the first response team' },
          { type: 'hack', x: -4, z: -41, duration: 4, label: 'Hack anchor relay 2', objective: 'Hack anchor relay 2/3',
            after: () => this.spawnWave(-4, -41, 18, 4, { hp: 70, damage: 9, credits: 30 }) },
          { type: 'killwave', target: 4, objective: 'Drop the second response team' },
          { type: 'hack', x: -78, z: -41, duration: 4, label: 'Hack anchor relay 3', objective: 'Hack anchor relay 3/3',
            after: () => this.spawnWave(-78, -41, 18, 5, { hp: 85, damage: 10, credits: 35 }) },
          { type: 'killwave', target: 5, objective: 'Survive the plaza sweep' },
          { type: 'dialogue', lines: DIALOGUE.m4_done }
        ]
      },
      {
        id: 'm5', title: 'REQUIEM FOR A COURIER', reward: 1000,
        stages: [
          { type: 'goto', x: LOCATIONS.spirePlaza.x, z: 4, r: 8, label: 'Walk into the plaza. Make the wall come to you.' },
          { type: 'dialogue', lines: DIALOGUE.boss_intro, sound: 'alarm' },
          { type: 'boss', objective: 'Destroy the Warden' },
          { type: 'dialogue', lines: DIALOGUE.ending }
        ]
      }
    ];
  }

  startGameplay() {
    this.startMission(0);
  }

  objectiveText() {
    if (!this.active || !this.stage) return '';
    return this.stage.objective || this.stage.label || '';
  }

  startMission(idx) {
    this.current = idx;
    const def = this.definitions[idx];
    this.game.ui.showMissionBanner(def.title);
    this.active = true;
    this.enterStage(0);
  }

  clearDynamic() {
    for (const it of this.dynamicInteractables) {
      const idx = this.game.world.interactables.indexOf(it);
      if (idx >= 0) this.game.world.interactables.splice(idx, 1);
    }
    this.dynamicInteractables = [];
    this.setBeacon(null);
  }

  addInteractable(def) {
    const it = { ...def, kind: def.kind || 'mission', dynamic: true };
    this.game.world.interactables.push(it);
    this.dynamicInteractables.push(it);
    return it;
  }

  spawnNpc(npcId, name, x, z) {
    if (!this.npcs[npcId]) {
      const f = makeHumanoid({
        torso: npcId === 'marrow' ? 0x5a1d38 : 0x1d3a5a,
        head: 0xc8a284, limbs: 0x22262e, glow: 0x001a22, visor: 0x00a8cc
      });
      f.group.position.set(x, 0, z);
      this.game.scene.add(f.group);
      const label = makeLabel(name, npcId === 'marrow' ? '#ff9a1f' : '#00e5ff');
      label.position.y = 2.15;
      f.group.add(label);
      this.npcs[npcId] = { figure: f, x, z };
    }
    const id = 'talk_' + npcId;
    const w = this.game.world.interactables;
    if (!w.some(i => i.id === id)) {
      const it = { id, x, z, r: 3, label: 'Talk to ' + name, kind: 'mission' };
      w.push(it);
      this.dynamicInteractables.push(it);
    }
    return this.npcs[npcId];
  }

  spawnWave(x, z, spread, count, opts) {
    for (let i = 0; i < count; i++) {
      const a = rand(Math.random, 0, Math.PI * 2);
      const r = rand(Math.random, spread * 0.4, spread);
      const sx = x + Math.sin(a) * r;
      const sz = z + Math.cos(a) * r;
      this.game.spawnEnemy(sx, sz, opts);
    }
  }

  setBeacon(x, z) {
    if (this.beacon) {
      this.game.scene.remove(this.beacon);
      this.beacon = null;
    }
    if (x === null || x === undefined) return;
    const g = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.6, 60, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff, transparent: true, opacity: 0.16,
        side: THREE.DoubleSide, depthWrite: false
      })
    );
    beam.position.y = 30;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.12, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.8 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.4;
    g.add(beam, ring);
    g.position.set(x, 0, z);
    this.game.scene.add(g);
    this.beacon = g;
    this.beaconRing = ring;
  }

  removeNpcInteract(npcId) {
    const idx = this.game.world.interactables.findIndex(i => i.id === 'talk_' + npcId);
    if (idx >= 0) this.game.world.interactables.splice(idx, 1);
    const di = this.dynamicInteractables.findIndex(i => i.id === 'talk_' + npcId);
    if (di >= 0) this.dynamicInteractables.splice(di, 1);
  }

  enterStage(i) {
    this.clearDynamic();
    this.hackTarget = null;
    this.hackProgress = 0;
    this.stageIdx = i;
    const def = this.definitions[this.current];
    if (i >= def.stages.length) {
      this.completeMission();
      return;
    }
    const s = def.stages[i];
    this.stage = s;
    this.stageState = {};

    switch (s.type) {
      case 'dialogue': {
        if (s.sound) this.game.audio.bossAlarm();
        this.game.dialogue(s.lines, () => {
          if (s.after) s.after();
          this.advance();
        });
        break;
      }
      case 'goto':
      case 'driveTo':
        this.setBeacon(s.x, s.z);
        this.game.ui.toast(s.label);
        break;
      case 'enterVehicle':
        this.game.ui.toast(s.objective);
        break;
      case 'interact':
        this.addInteractable({ id: s.id, x: s.x, z: s.z, r: s.r, label: s.label, kind: 'use' });
        this.setBeacon(s.x, s.z);
        break;
      case 'hack':
        this.addInteractable({ id: 'hack_' + i, x: s.x, z: s.z, r: 3, label: s.label, kind: 'hack' });
        this.setBeacon(s.x, s.z);
        break;
      case 'killwave':
        this.waveKillTarget = s.target;
        this.game.ui.toast(s.objective);
        break;
      case 'survive':
        this.stageState.timer = s.duration;
        this.stageState.spawnTimer = 0;
        this.stageState.spawned = 0;
        this.game.ui.toast(s.objective);
        break;
      case 'talk':
        this.spawnNpc(s.npcId, s.npcName, s.x, s.z);
        this.setBeacon(s.x, s.z);
        break;
      case 'flee':
        this.stageState.timer = s.timer;
        this.game.ui.toast(s.objective);
        this.game.ui.showTimer(s.timer);
        break;
      case 'boss':
        this.game.ui.toast(s.objective);
        this.boss = new (this.game.BossCtor)(this.game, LOCATIONS.bossSpawn.x, LOCATIONS.bossSpawn.z);
        this.game.boss = this.boss;
        this.minionTimer = 20;
        this.game.ui.showBossBar('WARDEN — UNIT 03');
        break;
      default:
        this.advance();
    }
    this.game.ui.setObjective(this.objectiveText());
  }

  advance() {
    this.game.ui.showTimer(null);
    this.enterStage(this.stageIdx + 1);
  }

  stageDone() {
    this.game.ui.setObjective('');
    const s = this.stage;
    setTimeout(() => {
      if (this.game.state !== 'menu' && this.stage === s) this.advance();
    }, 600);
  }

  completeMission() {
    const def = this.definitions[this.current];
    this.active = false;
    this.stage = null;
    this.clearDynamic();
    this.game.ui.setObjective('');
    this.game.addCredits(def.reward);
    this.game.audio.missionComplete();
    this.game.onMissionComplete(def.id);
    if (this.current + 1 < this.definitions.length) {
      this.game.ui.toast('MISSION COMPLETE — +' + def.reward + ' ¢');
      setTimeout(() => {
        if (this.game.state === 'playing' || this.game.state === 'paused') {
          this.startMission(this.current + 1);
        }
      }, 3500);
    }
  }

  onEnemyKilled() {
    if (!this.stage) return;
    if (this.stage.type === 'killwave') {
      this.stageState.kills = (this.stageState.kills || 0) + 1;
      if (this.stageState.kills >= this.waveKillTarget && this.aliveEnemies() === 0) {
        this.stageDone();
      }
    }
  }

  aliveEnemies() {
    return this.game.enemies.filter(e => !e.dead).length;
  }

  onBossDead() {
    this.game.ui.showBossBar(null);
    if (this.stage && this.stage.type === 'boss') this.stageDone();
  }

  onInteract(id) {
    if (!this.stage) return;
    const s = this.stage;
    if (s.type === 'interact' && s.id === id) {
      if (s.grant) this.game.player.giveWeapon(s.grant);
      if (s.toast) this.game.ui.toast(s.toast);
      this.game.audio.pickup();
      this.removeInteractableById(id);
      this.stageDone();
      return;
    }
    if (s.type === 'talk' && id === 'talk_' + s.npcId) {
      this.game.dialogue(s.lines, () => {
        if (s.after) s.after();
        this.removeNpcInteract(s.npcId);
        this.advance();
      });
    }
  }

  removeInteractableById(id) {
    const w = this.game.world.interactables;
    const idx = w.findIndex(i => i.id === id);
    if (idx >= 0) w.splice(idx, 1);
  }

  beginHack(it) {
    this.hackTarget = it;
    this.hackProgress = 0;
  }

  tickHack(dt) {
    if (!this.hackTarget) return false;
    const s = this.stage;
    if (!s || s.type !== 'hack') return false;
    this.hackProgress += dt / s.duration;
    if (Math.random() < 0.2) this.game.audio.hackTick();
    this.game.ui.showHackProgress(this.hackProgress);
    if (this.hackProgress >= 1) {
      const done = this.hackTarget;
      this.hackTarget = null;
      this.game.ui.showHackProgress(null);
      this.removeInteractableById(done.id);
      if (s.after) s.after();
      this.stageDone();
    }
    return true;
  }

  cancelHack() {
    if (this.hackTarget) {
      this.hackTarget = null;
      this.hackProgress = 0;
      this.game.ui.showHackProgress(null);
    }
  }

  update(dt) {
    if (!this.active || !this.stage) return;
    const s = this.stage;
    const pp = this.game.player.pos;

    if (this.beaconRing) {
      this.beaconRing.scale.setScalar(1 + Math.sin(this.game.time * 3) * 0.15);
    }

    switch (s.type) {
      case 'goto':
        if (dist2(pp.x, pp.z, s.x, s.z) < s.r * s.r) {
          this.game.audio.pickup();
          this.stageDone();
        }
        break;
      case 'driveTo':
        if (this.game.player.inCar && dist2(pp.x, pp.z, s.x, s.z) < s.r * s.r) {
          this.game.audio.pickup();
          this.stageDone();
        }
        break;
      case 'enterVehicle':
        if (this.game.player.inCar) this.stageDone();
        break;
      case 'survive': {
        this.stageState.timer -= dt;
        this.stageState.spawnTimer -= dt;
        const alive = this.aliveEnemies();
        if (this.stageState.spawned < s.count && alive < s.maxAlive && this.stageState.spawnTimer <= 0) {
          this.stageState.spawnTimer = 2.2;
          this.stageState.spawned++;
          this.spawnWave(s.spawn.x, s.spawn.z, s.spawn.spread, 1, s.opts);
        }
        this.game.ui.setObjective(`${s.objective} — ${Math.max(0, Math.ceil(this.stageState.timer))}s`);
        if (this.stageState.timer <= 0) {
          for (const e of this.game.enemies) {
            if (!e.dead && dist2(e.pos.x, e.pos.z, LOCATIONS.relay.x, LOCATIONS.relay.z) < 90000) e.takeDamage(9999, false);
          }
          this.stageDone();
        }
        break;
      }
      case 'flee': {
        this.stageState.timer -= dt;
        this.game.ui.showTimer(Math.max(0, this.stageState.timer));
        const d = dist(pp.x, pp.z, s.from.x, s.from.z);
        if (d >= s.dist) {
          this.game.audio.missionComplete();
          this.stageDone();
        } else if (this.stageState.timer <= 0) {
          this.stageState.timer = s.timer;
          this.game.ui.toast('RE-ACQUIRED — MOVE, NOW');
          this.spawnWave(s.from.x, s.from.z, 24, 4, { hp: 60, damage: 9, credits: 28 });
        }
        break;
      }
      case 'boss': {
        this.minionTimer -= dt;
        if (this.minionTimer <= 0 && this.aliveEnemies() < 3 && this.boss && !this.boss.dead) {
          this.minionTimer = 22;
          this.spawnWave(LOCATIONS.spirePlaza.x, LOCATIONS.spirePlaza.z - 50, 20, 2, { hp: 70, damage: 9, credits: 30 });
        }
        if (this.boss) {
          this.game.ui.updateBossBar(this.boss.hp / this.boss.maxHp);
        }
        break;
      }
    }
  }

  restoreProgress(missionIdx) {
    if (missionIdx >= this.definitions.length) {
      this.current = this.definitions.length - 1;
      this.active = false;
      this.game.ui.toast('THE RECORD IS OUT. VANTA REMEMBERS.');
      return;
    }
    if (missionIdx > 0) {
      this.current = missionIdx - 1;
      this.active = false;
      setTimeout(() => this.startMission(this.current + 1), 1200);
    }
  }
}
