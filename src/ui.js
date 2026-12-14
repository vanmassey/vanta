import { GRID, PITCH, HALF } from './world.js';
import { fmtCredits, fmtTime, clamp } from './utils.js';
import { WEAPONS, SHOP_ITEMS } from './weapons.js';
import { CODEX, SHARDS, TITLE, SUBTITLE, INTRO_CARD } from './lore.js';

const el = (tag, cls, parent, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
};

export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.buildHUD();
    this.buildMenus();
    this.toasts = [];
    this.dialogueTimer = null;
    this.minimapCtx = document.getElementById('minimap').getContext('2d');
  }

  buildHUD() {
    this.hud = el('div', 'hud hidden', this.root);
    const top = el('div', 'hud-top', this.hud);
    this.objectiveEl = el('div', 'objective', top, '');
    this.timerEl = el('div', 'timer hidden', top, '');

    const minimapWrap = el('div', 'minimap-wrap', this.hud);
    this.minimapCanvas = el('canvas', '', minimapWrap);
    this.minimapCanvas.id = 'minimap';
    this.minimapCanvas.width = 220;
    this.minimapCanvas.height = 220;

    const right = el('div', 'hud-right', this.hud);
    this.creditsEl = el('div', 'credits', right, '0 ¢');
    this.missionNameEl = el('div', 'mission-name', right, '');

    const bottom = el('div', 'hud-bottom', this.hud);
    this.healthWrap = el('div', 'bar-wrap health-wrap', bottom);
    this.healthBar = el('div', 'bar health', this.healthWrap);
    this.healthText = el('div', 'bar-text', this.healthWrap, '100');
    this.ammoEl = el('div', 'ammo', bottom, '—');

    this.crosshair = el('div', 'crosshair hidden', this.root, '<span></span><span></span><span></span><span></span>');
    this.hitmarker = el('div', 'hitmarker hidden', this.root, '✕');

    this.interactEl = el('div', 'interact hidden', this.root, '');
    this.hackWrap = el('div', 'hack-wrap hidden', this.root);
    this.hackBar = el('div', 'hack-bar', this.hackWrap);
    this.hackLabel = el('div', 'hack-label', this.hackWrap, 'HACKING');

    this.bossWrap = el('div', 'boss-wrap hidden', this.root);
    this.bossName = el('div', 'boss-name', this.bossWrap, '');
    this.bossBar = el('div', 'boss-bar', this.bossWrap);

    this.vignette = el('div', 'vignette', this.root);
    this.dialogueBox = el('div', 'dialogue hidden', this.root);
    this.dialogueWho = el('div', 'dialogue-who', this.dialogueBox, '');
    this.dialogueText = el('div', 'dialogue-text', this.dialogueBox, '');
    this.dialogueHint = el('div', 'dialogue-hint', this.dialogueBox, 'CLICK / F ▸');

    this.toastWrap = el('div', 'toast-wrap', this.root);
    this.banner = el('div', 'banner hidden', this.root);
  }

  buildMenus() {
    this.mainMenu = el('div', 'menu main-menu', this.root);
    const title = el('div', 'title', this.mainMenu, TITLE);
    el('div', 'subtitle', this.mainMenu, SUBTITLE);
    const intro = el('div', 'intro-card', this.mainMenu, INTRO_CARD.join('<br>'));
    void intro;
    const btns = el('div', 'menu-btns', this.mainMenu);
    this.newGameBtn = el('button', 'menu-btn', btns, 'NEW GAME');
    this.continueBtn = el('button', 'menu-btn hidden', btns, 'CONTINUE');
    this.controlsBtn = el('button', 'menu-btn', btns, 'CONTROLS');
    this.codexBtn = el('button', 'menu-btn', btns, 'CODEX');
    el('div', 'menu-foot', this.mainMenu, 'Requires mouse + keyboard · click NEW GAME, then click the city to lock your mouse');

    this.controlsMenu = el('div', 'menu hidden', this.root);
    el('div', 'menu-title', this.controlsMenu, 'CONTROLS');
    el('div', 'controls-list', this.controlsMenu, `
      <div><b>W A S D</b> — move</div>
      <div><b>MOUSE</b> — look · <b>LMB</b> — fire · <b>RMB</b> — aim</div>
      <div><b>SHIFT</b> — sprint · <b>SPACE</b> — jump</div>
      <div><b>R</b> — reload · <b>1 2 3 4</b> — weapons</div>
      <div><b>F</b> (hold) — interact / hack · <b>E</b> — enter / exit car</div>
      <div><b>TAB</b> — objective · <b>ESC</b> — pause</div>`);
    this.controlsBackBtn = el('button', 'menu-btn', this.controlsMenu, 'BACK');

    this.codexMenu = el('div', 'menu hidden', this.root);
    el('div', 'menu-title', this.codexMenu, 'CODEX');
    this.codexList = el('div', 'codex-list', this.codexMenu, '');
    this.codexBackBtn = el('button', 'menu-btn', this.codexMenu, 'BACK');

    this.pauseMenu = el('div', 'menu hidden', this.root);
    el('div', 'menu-title', this.pauseMenu, 'PAUSED');
    const pbtns = el('div', 'menu-btns', this.pauseMenu);
    this.resumeBtn = el('button', 'menu-btn', pbtns, 'RESUME');
    this.saveBtn = el('button', 'menu-btn', pbtns, 'SAVE');
    this.pauseCodexBtn = el('button', 'menu-btn', pbtns, 'CODEX');
    this.quitBtn = el('button', 'menu-btn', pbtns, 'QUIT TO MENU');

    this.deathScreen = el('div', 'menu death hidden', this.root);
    el('div', 'menu-title red', this.deathScreen, 'LINE DEATH');
    el('div', 'death-sub', this.deathScreen, 'The city filed the incident as weather.');
    this.respawnBtn = el('button', 'menu-btn', this.deathScreen, 'REBOOT');

    this.endingScreen = el('div', 'menu ending hidden', this.root);
    el('div', 'menu-title', this.endingScreen, 'SIGNAL ENDED');
    this.endingStats = el('div', 'ending-stats', this.endingScreen, '');
    this.freeRoamBtn = el('button', 'menu-btn', this.endingScreen, 'KEEP WALKING VANTA');

    this.shopMenu = el('div', 'menu hidden', this.root);
    el('div', 'menu-title', this.shopMenu, 'STREET KIOSK');
    this.shopCredits = el('div', 'shop-credits', this.shopMenu, '');
    this.shopList = el('div', 'shop-list', this.shopMenu, '');
    this.shopCloseBtn = el('button', 'menu-btn', this.shopMenu, 'LEAVE');
  }

  show(name) {
    for (const m of [this.mainMenu, this.controlsMenu, this.codexMenu, this.pauseMenu, this.deathScreen, this.endingScreen, this.shopMenu]) {
      m.classList.add('hidden');
    }
    if (name) {
      this[name].classList.remove('hidden');
      this.hud.classList.add('hidden');
    } else {
      this.hud.classList.remove('hidden');
    }
  }

  setHudVisible(v) {
    this.hud.classList.toggle('hidden', !v);
    this.crosshair.classList.toggle('hidden', !v);
  }

  setObjective(t) {
    this.objectiveEl.textContent = t ? '◤ ' + t : '';
  }

  setMissionName(t) {
    this.missionNameEl.textContent = t;
  }

  toast(msg, ms = 3200) {
    const t = el('div', 'toast', this.toastWrap, msg);
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 600);
  }

  showMissionBanner(title) {
    this.banner.textContent = title;
    this.banner.classList.remove('hidden');
    this.setMissionName(title);
    setTimeout(() => this.banner.classList.add('hidden'), 2800);
  }

  damageFlash() {
    this.vignette.style.opacity = '0.85';
    setTimeout(() => { this.vignette.style.opacity = '0'; }, 120);
  }

  hitmarkerFlash(head) {
    this.hitmarker.classList.remove('hidden');
    this.hitmarker.style.color = head ? '#ff2d78' : '#ffffff';
    setTimeout(() => this.hitmarker.classList.add('hidden'), 120);
  }

  showInteract(text) {
    if (text) {
      this.interactEl.innerHTML = text;
      this.interactEl.classList.remove('hidden');
    } else {
      this.interactEl.classList.add('hidden');
    }
  }

  showHackProgress(p) {
    if (p === null || p === undefined) {
      this.hackWrap.classList.add('hidden');
      return;
    }
    this.hackWrap.classList.remove('hidden');
    this.hackBar.style.width = (p * 100).toFixed(0) + '%';
  }

  showTimer(seconds) {
    if (seconds === null || seconds === undefined) {
      this.timerEl.classList.add('hidden');
      return;
    }
    this.timerEl.classList.remove('hidden');
    this.timerEl.textContent = fmtTime(seconds);
  }

  showBossBar(name) {
    if (!name) {
      this.bossWrap.classList.add('hidden');
      return;
    }
    this.bossWrap.classList.remove('hidden');
    this.bossName.textContent = name;
    this.updateBossBar(1);
  }

  updateBossBar(frac) {
    this.bossBar.style.width = (clamp(frac, 0, 1) * 100).toFixed(1) + '%';
  }

  showDialogue(lines, onDone) {
    this.dialogueBox.classList.remove('hidden');
    const startedAt = performance.now();
    let i = 0;
    const showLine = () => {
      if (i >= lines.length) {
        this.dialogueBox.classList.add('hidden');
        clearTimeout(this.dialogueTimer);
        document.removeEventListener('click', clickHandler);
        if (onDone) onDone();
        return;
      }
      this.dialogueWho.textContent = lines[i].who;
      this.dialogueWho.style.color = lines[i].who === 'KESS' ? '#00e5ff' : lines[i].who === 'MARROW' ? '#ff9a1f' : lines[i].who === 'JUNO' ? '#7cff4f' : '#ff3344';
      this.dialogueText.textContent = '“' + lines[i].text + '”';
      i++;
      clearTimeout(this.dialogueTimer);
      this.dialogueTimer = setTimeout(showLine, Math.max(2600, lines[i - 1].text.length * 55));
    };
    const clickHandler = () => {
      if (performance.now() - startedAt < 350) return;
      this.game.audio.uiClick();
      clearTimeout(this.dialogueTimer);
      showLine();
    };
    document.addEventListener('click', clickHandler);
    showLine();
  }

  updateHUD() {
    const g = this.game;
    const p = g.player;
    this.healthBar.style.width = (clamp(p.health / p.maxHealth, 0, 1) * 100) + '%';
    this.healthBar.style.background = p.health < p.maxHealth * 0.3 ? '#ff3344' : '#00e5ff';
    this.healthText.textContent = Math.ceil(p.health);
    this.creditsEl.textContent = fmtCredits(g.credits) + ' ¢';
    if (p.inCar) {
      const c = p.inCar;
      this.ammoEl.innerHTML = `VEHICLE<br><span class="dim">${Math.round(c.hp)}% frame</span>`;
    } else {
      const a = p.ammo[p.current];
      this.ammoEl.innerHTML = `${WEAPONS[p.current].name}<br><span class="ammo-count">${a.mag}</span><span class="dim"> / ${a.reserve}</span>`;
    }
  }

  drawMinimap() {
    const g = this.game;
    const ctx = this.minimapCtx;
    const S = 220;
    const scale = 0.55;
    const px = g.player.pos.x, pz = g.player.pos.z;
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(6,9,15,0.85)';
    ctx.fillRect(0, 0, S, S);

    const toX = (x) => (x - px) * scale + S / 2;
    const toY = (z) => (z - pz) * scale + S / 2;

    ctx.strokeStyle = 'rgba(80,100,140,0.55)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i <= GRID; i++) {
      const rx = -HALF + i * PITCH;
      ctx.beginPath();
      ctx.moveTo(toX(rx), 0); ctx.lineTo(toX(rx), S);
      ctx.stroke();
      const rz = -HALF + i * PITCH;
      ctx.beginPath();
      ctx.moveTo(0, toY(rz)); ctx.lineTo(S, toY(rz));
      ctx.stroke();
    }

    if (g.missions.beacon) {
      const bx = g.missions.beacon.position.x, bz = g.missions.beacon.position.z;
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.arc(toX(bx), toY(bz), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,229,255,0.5)';
      ctx.beginPath();
      ctx.arc(toX(bx), toY(bz), 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#ff3344';
    for (const e of g.enemies) {
      if (e.dead || e.state === 'idle') continue;
      ctx.fillRect(toX(e.pos.x) - 2, toY(e.pos.z) - 2, 4, 4);
    }
    ctx.fillStyle = '#7cff4f';
    for (const c of g.traffic) {
      ctx.fillRect(toX(c.pos.x) - 1.5, toY(c.pos.z) - 1.5, 3, 3);
    }

    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(Math.PI - (g.player.inCar ? g.player.inCar.heading : g.player.yaw));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(0,229,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
  }

  openShop() {
    const g = this.game;
    this.show('shopMenu');
    this.renderShop();
  }

  renderShop() {
    const g = this.game;
    this.shopCredits.textContent = 'CREDITS: ' + fmtCredits(g.credits) + ' ¢';
    this.shopList.innerHTML = '';
    for (const item of SHOP_ITEMS) {
      let name, price, desc, owned = false;
      if (item.kind === 'weapon') {
        const w = WEAPONS[item.id];
        name = w.name; price = w.price; desc = `${w.damage} dmg · ${w.rpm} rpm`;
        owned = g.player.owned.has(item.id);
      } else if (item.kind === 'upgrade') {
        name = item.name; price = item.price; desc = item.desc;
        owned = item.id === 'weave' ? g.player.weave : g.player.magsExtended;
      } else {
        name = item.name; price = item.price; desc = item.desc;
      }
      const row = el('div', 'shop-item', this.shopList);
      el('div', 'shop-item-name', row, `${name}<span class="dim"> — ${desc}</span>`);
      const btn = el('button', 'shop-btn', row, owned ? 'OWNED' : fmtCredits(price) + ' ¢');
      btn.disabled = owned || g.credits < price;
      btn.onclick = () => {
        if (g.buyItem(item)) {
          this.game.audio.cash();
          this.renderShop();
        }
      };
    }
  }

  openCodex() {
    const g = this.game;
    this.codexList.innerHTML = '';
    for (const entry of CODEX) {
      if (entry.id === 'city' || entry.id === 'blackline' || g.codexUnlocked.has(entry.id)) {
        el('div', 'codex-entry', this.codexList,
          `<div class="codex-title">${entry.title}</div><div class="codex-text">${entry.text}</div>`);
      }
    }
    el('div', 'codex-title gap', this.codexList, 'DATA SHARDS');
    const found = SHARDS.filter(s => g.shardsFound.has(s.id)).length;
    el('div', 'dim', this.codexList, `Recovered ${found} of ${SHARDS.length}`);
    for (const s of SHARDS) {
      if (g.shardsFound.has(s.id)) {
        el('div', 'codex-entry', this.codexList,
          `<div class="codex-title">${s.title}</div><div class="codex-text">${s.text}</div>`);
      }
    }
    this.show('codexMenu');
  }
}
