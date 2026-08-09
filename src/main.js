/**
 * Ponto de entrada. Monta simulacao + renderizador + interface e roda o laco.
 */

import { SimulationManager, SHIP_MODES } from './core/SimulationManager.js';
import { Renderer } from './render/Renderer.js';
import { InputManager } from './control/InputManager.js';
import { ScientificHUD } from './ui/ScientificHUD.js';
import { ControlPanel } from './ui/ControlPanel.js';
import { ComparisonMode } from './ui/ComparisonMode.js';
import { AudioSystem } from './audio/AudioSystem.js';
import { bus } from './core/EventBus.js';
import { clamp } from './core/MathUtils.js';
import { C } from './core/Constants.js';
import { scaleForQuality, applyQuality, QUALITY_PRESETS } from './render/QualityPresets.js';
import { applyCameraPreset, CAMERA_PRESET_ORDER } from './control/CameraPresets.js';

const $ = (id) => document.getElementById(id);

class App {
  constructor() {
    this.canvas = $('gl');
    this.sim = new SimulationManager();
    this.audio = new AudioSystem(this.sim.settings);
    this._skyDirty = false;
    this._resizeDirty = true;
    this._uiHidden = false;
    this._navTimer = 0;
    this._capturing = false;
  }

  async boot() {
    const bar = $('boot-bar');
    const msg = $('boot-msg');
    const step = async (pct, text, fn) => {
      if (bar) bar.style.width = `${pct}%`;
      if (msg) msg.textContent = text;
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      return fn?.();
    };

    try {
      await step(8, 'inicializando WebGL2…', () => {
        this.renderer = new Renderer(this.canvas);
      });

      await step(24, 'carregando configuracoes…', () => {
        this.sim.settings.loadLocal();
        applyQuality(this.sim.settings, this.sim.settings.get('render.quality'));
        this.sim.perf.syncFromSettings();
      });

      await step(38, 'construindo a esfera celeste (catalogo + campo procedural)…', () => {
        this.renderer.buildSky(this.sim.settings);
      });

      await step(62, 'montando a cena…', () => {
        this.sim.loadPreset('sgrA');
      });

      await step(78, 'montando a interface…', () => {
        this.hud = new ScientificHUD(this.sim);
        this.panel = new ControlPanel(this.sim, this);
        this.compare = new ComparisonMode(this.sim);
        this.input = new InputManager(this.canvas);
        this._bindKeys();
        this._bindWindow();
      });

      await step(94, 'compilando o integrador geodesico…', () => {
        this._resize();
        this.sim.update(performance.now());
        this.renderer.render(this._state());
      });

      await step(100, 'pronto', () => {});

      const info = this.renderer.info;
      console.log('%cKERR — simulador de buraco negro', 'color:#57b7ff;font-weight:bold');
      console.table(info);

      $('boot')?.classList.add('done');
      setTimeout(() => $('boot')?.remove(), 800);

      this.toast(
        'Clique na tela para capturar o mouse. H = ajuda. '
        + `${this.sim.blackHole.name}: ${this.sim.universe.sceneNote.slice(0, 120)}…`,
        'info', 9000);

      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    } catch (e) {
      console.error(e);
      const err = $('boot-err');
      if (err) err.textContent = String(e.message || e);
      if (msg) msg.textContent = 'falha na inicializacao';
    }
  }

  /* ------------------------------------------------------------------ */

  _bindWindow() {
    window.addEventListener('resize', () => this.requestResize());
    // troca de cena muda a luminancia em ordens de grandeza: readapta na hora
    bus.on('sim:preset', () => this.renderer?.post.resetAdaptation());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.audio.suspend();
      else this.audio.resume();
    });
    this.canvas.addEventListener('click', () => {
      if (this.audio.init()) this.audio.resume();
    }, { once: false });
  }

  _bindKeys() {
    bus.on('input:keydown', (code, e) => {
      const s = this.sim.settings;
      switch (code) {
        case 'Tab':
          this._uiHidden = !this._uiHidden;
          $('ui')?.classList.toggle('ui-off', this._uiHidden);
          e.preventDefault();
          break;
        case 'KeyH': $('help')?.classList.toggle('hidden'); break;
        case 'KeyC': this.compare.toggle(); break;
        case 'KeyK': s.set('ui.clocks', !s.get('ui.clocks')); break;
        case 'KeyL': s.set('ui.trajectory', !s.get('ui.trajectory')); break;
        case 'KeyM': s.set('render.markers', !s.get('render.markers')); break;
        case 'KeyP': s.set('time.paused', !s.get('time.paused')); break;
        case 'KeyU': this._cycleUnits(); break;
        case 'KeyO': {
          const ok = this.sim.ship.insertCircularOrbit(this.sim.blackHole, this.sim.universe.bodies);
          this.toast(ok ? 'Orbita circular inserida neste raio.'
            : 'Nao existe orbita circular estavel aqui (abaixo da ISCO).', ok ? 'good' : 'crit');
          this.audio.blip(ok ? 980 : 320);
          break;
        }
        case 'KeyZ': this.sim.ship.inertialDamping = !this.sim.ship.inertialDamping;
          this.toast(`Freio inercial ${this.sim.ship.inertialDamping ? 'ligado' : 'desligado'}.`);
          break;
        case 'KeyX': this.sim.ship.throttle = 0; this.sim.ship.disengageAutopilot();
          this.toast('Empuxo cortado — a inercia continua.'); break;
        case 'KeyT': this.sim.cycleTarget(1); this.panel.refreshNav(); this.audio.blip(660); break;
        case 'KeyG': this.sim.cycleTarget(-1); this.panel.refreshNav(); this.audio.blip(560); break;
        case 'Space': {
          if (this.sim.ship.autopilot.active) { this.sim.ship.disengageAutopilot(); this.toast('Piloto automatico desligado.'); }
          else { this.sim.engageAutopilot(); this.toast(`Piloto automatico → ${this.sim.currentTarget?.name}`); }
          this.panel.refreshNav();
          break;
        }
        case 'Digit1': this.sim.setMode(SHIP_MODES.FREE); this.toast('MODO LIVRE — voo sem gravidade.'); break;
        case 'Digit2': this.sim.setMode(SHIP_MODES.SHIP); this.toast('MODO NAVE — inercia e gravidade completas.'); break;
        case 'Digit3': this.sim.setMode(SHIP_MODES.SCIENCE);
          this.toast('MODO OBSERVADOR — camera ancorada; nao e uma orbita geodesica.'); break;
        case 'Comma': s.set('time.scale', s.get('time.scale') - 0.5); break;
        case 'Period': s.set('time.scale', s.get('time.scale') + 0.5); break;
        case 'F2': this.captureImage(); e.preventDefault(); break;
        case 'F4': {
          const i = (CAMERA_PRESET_ORDER.indexOf(this._camPreset ?? '') + 1)
                    % CAMERA_PRESET_ORDER.length;
          this._camPreset = CAMERA_PRESET_ORDER[i];
          const a = s.get('export.width') / s.get('export.height');
          const p = applyCameraPreset(this.sim, this._camPreset, a);
          this.toast(`${p.label} — ${p.note}`, 'info', 7000);
          e.preventDefault();
          break;
        }
        case 'Escape': this.input.exitLock(); break;
        default: break;
      }
    });
  }

  _cycleUnits() {
    const opts = ['auto', 'm', 'km', 'au', 'ly', 'pc', 'Rs'];
    const cur = this.sim.settings.get('ui.units');
    const next = opts[(opts.indexOf(cur) + 1) % opts.length];
    this.sim.settings.set('ui.units', next);
    this.toast(`Unidade: ${next}`);
  }

  requestSkyRebuild() { this._skyDirty = true; }
  requestResize() { this._resizeDirty = true; }

  /**
   * Captura em alta resolucao.
   *
   * O laco principal e SUSPENSO durante a captura. Isso nao e detalhe de
   * interface: os ladrilhos sao renderizados em chamadas separadas, e se o
   * tempo da simulacao avancasse entre eles o disco giraria e os ladrilhos
   * nao casariam. Suspender o laco congela a cena inteira.
   */
  async captureImage() {
    if (this._capturing) return;
    const s = this.sim.settings;
    const cap = this.renderer.capture;

    const fmts = await cap.detectFormats();
    let format = s.get('export.format');
    if (!fmts[format]) {
      this.toast(`Este navegador nao codifica ${format.toUpperCase()}; usando PNG.`, 'crit', 7000);
      format = 'png';
    }

    this._capturing = true;
    const bar = $('capture-bar');
    const wrap = $('capture-bar-wrap');
    const status = $('capture-status');
    if (wrap) wrap.style.display = 'block';
    const btn = $('btn-capture');
    if (btn) { btn.disabled = true; btn.textContent = 'CAPTURANDO…'; }

    try {
      const { blob, name, info } = await cap.capture(this.sim, {
        width: s.get('export.width'),
        height: s.get('export.height'),
        format,
        quality: s.get('export.quality'),
        supersample: s.get('export.supersample'),
        onProgress: (p) => {
          const pct = p.total ? (100 * p.done) / p.total : 0;
          if (bar) bar.style.width = `${pct.toFixed(1)}%`;
          if (status) status.textContent = `${p.phase}… ${p.done}/${p.total}`;
        },
      });
      cap.download(blob, name);
      const mb = (info.bytes / 1048576).toFixed(2);
      if (status) {
        status.textContent = `${name} — ${info.width}×${info.height}, `
          + `${info.supersample}× supersampling, ${info.tiles} ladrilhos, `
          + `${mb} MB em ${info.seconds.toFixed(1)} s.`;
      }
      this.toast(`${name} salvo — ${info.width}×${info.height}, ${mb} MB`, 'good', 9000);
      this.audio.blip(1180);
    } catch (e) {
      console.error(e);
      this.toast(`Falha na captura: ${e.message}`, 'crit', 9000);
      if (status) status.textContent = `falha: ${e.message}`;
    } finally {
      this._capturing = false;
      if (btn) { btn.disabled = false; btn.textContent = 'CAPTURAR IMAGEM'; }
      if (wrap) setTimeout(() => { wrap.style.display = 'none'; }, 1200);
      this._resizeDirty = true;
    }
  }

  onPresetChanged(p) {
    this.panel.refreshNav();
    this.hud.forceUpdate();
    this.toast(`${p.name} — ${p.note}`, 'info', 11000);
  }

  toast(text, level = 'info', ms = 5000) {
    const host = $('alerts');
    if (!host) return;
    const div = document.createElement('div');
    div.className = `alert ${level === 'crit' ? '' : level}`;
    div.textContent = text;
    div.style.maxWidth = '62vw';
    div.style.textAlign = 'center';
    host.appendChild(div);
    setTimeout(() => div.remove(), ms);
  }

  /**
   * O preset define um teto; o controle manual multiplica esse teto e o
   * gerenciador adaptativo atua somente sobre o resultado efetivo.
   */
  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const presetScale = scaleForQuality(this.sim.settings.get('render.quality'), h * dpr);
    const userScale = this.sim.settings.get('render.resolutionScale');
    const base = clamp(presetScale * userScale, 0.2, 1.5);
    this.sim.perf.setResolutionBase(base);
    this.renderer.resize(w, h, this.sim.perf.resolutionScale);
  }

  /* ------------------------------------------------------------------ */

  _readInput(dt) {
    const inp = this.input;
    const ship = this.sim.ship;
    if (!inp) return;

    const m = inp.consumeMouse();
    if (this.sim.mode === SHIP_MODES.SCIENCE && this.sim.camera.mount === 'orbit') {
      if (inp.locked) this.sim.camera.orbitInput(m.dx, m.dy, 0);
      if (m.wheel) this.sim.camera.orbitInput(0, 0, m.wheel);
    } else {
      if (inp.locked && (m.dx || m.dy)) ship.applyLook(m.dx, m.dy);
      if (m.wheel) {
        const fov = this.sim.settings.get('render.fovDeg');
        this.sim.settings.set('render.fovDeg', fov + m.wheel * 3);
      }
    }

    if (ship.autopilot.active) return;

    const x = inp.axis('KeyA', 'KeyD');
    const y = inp.axis('KeyF', 'KeyR');
    const z = inp.axis('KeyS', 'KeyW');
    ship.setThrust(x, y, z);

    const boost = inp.down('ShiftLeft') || inp.down('ShiftRight');
    const fine = inp.down('ControlLeft') || inp.down('ControlRight');
    const any = x !== 0 || y !== 0 || z !== 0;
    const targetThrottle = any ? (boost ? 1 : fine ? 0.06 : 0.45) : 0;
    ship.throttle += (targetThrottle - ship.throttle) * Math.min(1, dt * 12);
    if (ship.throttle < 1e-3) ship.throttle = 0;

    const roll = inp.axis('KeyE', 'KeyQ');
    if (roll !== 0) ship.applyTorque(0, 0, roll * 0.55, dt);
    if (inp.down('ArrowUp')) ship.applyTorque(-0.5, 0, 0, dt);
    if (inp.down('ArrowDown')) ship.applyTorque(0.5, 0, 0, dt);
    if (inp.down('ArrowLeft')) ship.applyTorque(0, 0.5, 0, dt);
    if (inp.down('ArrowRight')) ship.applyTorque(0, -0.5, 0, dt);
  }

  _state() {
    return {
      camera: this.sim.camera,
      blackHole: this.sim.blackHole,
      settings: this.sim.settings,
      fo: this.sim.fo,
      universe: this.sim.universe,
      perf: this.sim.perf,
      transients: this.sim.transients,
      time: this.sim.time,
      skyTexture: null,
    };
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    // durante a captura o laco fica suspenso: a cena precisa ficar congelada
    // entre um ladrilho e outro, senao o disco gira e os ladrilhos nao casam
    if (this._capturing) return;
    const t0 = performance.now();

    if (this._resizeDirty) { this._resize(); this._resizeDirty = false; }
    if (this._skyDirty) {
      this.renderer.buildSky(this.sim.settings);
      this._skyDirty = false;
    }

    this._readInput(this.sim.time.dtWall || 1 / 60);
    this.sim.update(now);
    this.renderer.render(this._state());
    this.sim.renderTelemetry = this.renderer.telemetry.report;

    this.hud.update(this.sim.time.dtWall);

    // navegacao atualiza devagar (evita reconstruir DOM a cada quadro)
    this._navTimer += this.sim.time.dtWall;
    if (this._navTimer > 0.5) { this._navTimer = 0; this.panel.refreshNav(); }

    const d = this.sim.diagnostics;
    this.audio.update(this.sim.time.dtWall, {
      throttle: this.sim.ship.throttle,
      accel: this.sim.ship.lastAccelMag,
      alerts: this.sim.alerts,
      insideShip: this.sim.mode !== SHIP_MODES.FREE && this.sim.camera.mount === 'cockpit',
      tidalStress: d?.tidalHuman ? clamp(Math.log10(Math.max(d.tidalHuman, 1e-6) / C.g0 + 1) / 3, 0, 1) : 0,
      radioNoise: d?.rRg ? clamp(1 / Math.log10(Math.max(d.rRg, 2)) - 0.25, 0, 1) : 0,
    });

    const frameMs = performance.now() - t0;
    const prevScale = this.sim.perf.resolutionScale;
    this.sim.perf.update(Math.max(frameMs, this.sim.time.dtWall * 1000));
    if (Math.abs(this.sim.perf.resolutionScale - prevScale) > 1e-3) this._resizeDirty = true;
  }
}

const app = new App();
if (new URLSearchParams(window.location.search).has('debug')) {
  Object.defineProperty(window, 'KERR', { value: app, configurable: false });
}
app.boot();
