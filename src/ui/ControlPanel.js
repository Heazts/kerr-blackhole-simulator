/**
 * ControlPanel — gera os controles a partir do esquema de configuracao.
 * Cada controle exibe seu rotulo de fidelidade (EXATO / APROX / VISUAL).
 */

import { SCHEMA } from '../core/SettingsManager.js';
import { BH_PRESETS, PROFILES } from '../universe/Presets.js';
import { bus } from '../core/EventBus.js';
import * as U from '../core/Units.js';
import { C } from '../core/Constants.js';
import { EXPORT_SIZES, WALLPAPER_PRESETS } from '../render/CaptureSystem.js';
import { CAMERA_PRESETS, CAMERA_PRESET_ORDER, applyCameraPreset } from '../control/CameraPresets.js';
import { QUALITY_PRESETS, applyQuality } from '../render/QualityPresets.js';

const $ = (id) => document.getElementById(id);

const TABS = {
  't-bh': [
    'bh.massSun', 'bh.spin', 'bh.prograde', 'bh.tiltDeg', 'bh.tiltAzimuth',
    '--Relatividade',
    'relativity.lensing', 'relativity.aberration', 'relativity.doppler',
    'relativity.beaming', 'relativity.redshift', 'relativity.timeDilation',
    'relativity.strength',
  ],
  't-disk': [
    'disk.enabled', 'disk.inner', 'disk.outer', 'disk.thickness', 'disk.density',
    'disk.eddington', 'disk.emisSlope', 'disk.tempScale', 'disk.turbulence',
    '--Jatos relativisticos',
    'jets.enabled', 'jets.power', 'jets.opening', 'jets.length',
  ],
  't-render': [
    'render.quality',
    'render.resolutionScale', 'render.adaptiveQuality', 'render.maxSteps',
    'render.stepScale', 'render.integrateR',
    '--Camera',
    'render.fovDeg', 'render.exposure', 'render.autoExposure', 'render.autoKey',
    'render.motionBlur',
    '--Imagem',
    'render.bloom', 'render.bloomThreshold', 'render.tonemap', 'render.contrast',
    'render.saturation', 'render.vignette', 'render.colorMode', 'render.markers',
    'render.diskBrightness',
  ],
  't-phys': [
    'physics.gravityMode', 'physics.limitToC', 'physics.tidalWarn',
    '--Nave',
    'ship.maxThrust', 'ship.rcsRate', 'ship.damping', 'ship.mouseSens', 'ship.invertY',
    '--Tempo',
    'time.scale', 'time.paused',
    '--Interface',
    'ui.clocks', 'ui.units', 'ui.trajectory',
    '--Audio',
    'audio.enabled', 'audio.volume', 'audio.vacuumSilence',
  ],
  't-univ': [
    'sky.milkyWay', 'sky.nebula', 'sky.galaxies', 'sky.dust',
    'render.skyBoost', 'render.starDensity',
  ],
};

/** Campos que vivem na aba de exportacao, montados a parte */
const EXPORT_FIELDS = [
  'export.width', 'export.height', 'export.format',
  'export.quality', 'export.supersample',
];

const FID_LABEL = { exact: 'EXATO', approx: 'APROX', visual: 'VISUAL' };

export class ControlPanel {
  constructor(sim, app) {
    this.sim = sim;
    this.app = app;
    this.inputs = new Map();
    this._build();
    bus.on('settings:changed', (k) => this.sync(k));
    bus.on('sim:preset', () => { this.sync('*'); this.markPreset(); });
    bus.on('settings:profile', (n, p) => {
      const note = $('profile-note');
      if (note) note.textContent = p.note;
    });
  }

  _build() {
    // abas
    document.querySelectorAll('.tab').forEach((t) => {
      t.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
        document.querySelectorAll('.tabpane').forEach((x) => x.classList.remove('active'));
        t.classList.add('active');
        $(t.dataset.tab)?.classList.add('active');
      });
    });

    for (const [pane, keys] of Object.entries(TABS)) {
      const host = $(pane);
      if (!host) continue;
      for (const k of keys) {
        if (k.startsWith('--')) {
          const h = document.createElement('h4');
          h.textContent = k.slice(2);
          host.appendChild(h);
        } else {
          host.appendChild(this._control(k));
        }
      }
    }

    this._buildPresets();
    this._buildNav();
    this._buildButtons();
    this._buildExport();
    this.sync('*');
  }

  /* ---------------- aba de exportacao ---------------- */

  _buildExport() {
    // enquadramentos de camera
    const camHost = $('cam-presets');
    if (camHost) {
      for (const id of CAMERA_PRESET_ORDER) {
        const p = CAMERA_PRESETS[id];
        const div = document.createElement('div');
        div.className = 'preset';
        div.innerHTML = `<span class="pn">${p.label}</span>`
          + `<span class="pm">${p.distanceRg} r_g · ${p.inclinationDeg}°</span>`;
        div.title = p.note;
        div.addEventListener('click', () => {
          const a = this.sim.settings.get('export.width') / this.sim.settings.get('export.height');
          applyCameraPreset(this.sim, id, a);
          const n = $('cam-note');
          if (n) n.textContent = p.note;
          this.app.toast(`Enquadramento: ${p.label}`);
        });
        camHost.appendChild(div);
      }
    }

    // papel de parede: define a resolucao E aplica composicao cinematografica
    const wallHost = $('wall-presets');
    if (wallHost) {
      for (const w of WALLPAPER_PRESETS) {
        const div = document.createElement('div');
        div.className = 'preset';
        div.innerHTML = `<span class="pn">${w.label}</span>`
          + `<span class="pm">${w.w}×${w.h}</span>`;
        div.addEventListener('click', () => {
          this.sim.settings.set('export.width', w.w);
          this.sim.settings.set('export.height', w.h);
          applyCameraPreset(this.sim, 'thirds', w.w / w.h);
          this.sync('*');
          this._updateEstimate();
          this.app.toast(`Papel de parede ${w.label} — enquadrado. Use CAPTURAR IMAGEM.`);
        });
        wallHost.appendChild(div);
      }
    }

    // resolucoes padrao
    const sizeHost = $('size-presets');
    if (sizeHost) {
      for (const sz of EXPORT_SIZES) {
        const b = document.createElement('button');
        b.textContent = sz.id === 'uhd8k' ? '8K' : sz.label.split(' (')[1]?.replace(')', '') ?? sz.id;
        b.title = sz.label;
        b.addEventListener('click', () => {
          this.sim.settings.set('export.width', sz.w);
          this.sim.settings.set('export.height', sz.h);
          this.sync('*'); this._updateEstimate();
        });
        sizeHost.appendChild(b);
      }
    }

    const fieldHost = $('export-fields');
    if (fieldHost) for (const k of EXPORT_FIELDS) fieldHost.appendChild(this._control(k));

    $('btn-capture')?.addEventListener('click', () => this.app.captureImage());
    this._updateEstimate();
  }

  _updateEstimate() {
    const el = $('export-est');
    if (!el) return;
    const s = this.sim.settings;
    const w = s.get('export.width'), h = s.get('export.height');
    const ss = s.get('export.supersample');
    const px = w * h * ss * ss;
    const tiles = Math.ceil((w * ss) / 1024) * Math.ceil((h * ss) / 1024);
    el.textContent = `${w}×${h} com ${ss}× supersampling = `
      + `${(px / 1e6).toFixed(1)} milhoes de raios geodesicos, em ${tiles} ladrilhos.`;
  }

  _control(key) {
    const meta = SCHEMA[key];
    const wrap = document.createElement('div');
    wrap.className = 'row';
    if (!meta) { wrap.textContent = `?? ${key}`; return wrap; }

    const tag = `<span class="tag ${meta.fid}">${FID_LABEL[meta.fid]}</span>`;

    if (typeof meta.def === 'boolean') {
      const lab = document.createElement('label');
      lab.className = 'check';
      lab.innerHTML = `<input type="checkbox"><span>${meta.label}</span>${tag}`;
      const inp = lab.querySelector('input');
      inp.addEventListener('change', () => this._set(key, inp.checked));
      this.inputs.set(key, { inp, kind: 'bool' });
      wrap.appendChild(lab);
      return wrap;
    }

    if (meta.options) {
      const lab = document.createElement('label');
      lab.className = 'slider';
      lab.innerHTML = `<span>${meta.label}${tag}</span>`;
      const sel = document.createElement('select');
      for (const o of meta.options) {
        const opt = document.createElement('option');
        opt.value = String(o);
        opt.textContent = optionLabel(key, o);
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        const v = typeof meta.def === 'number' ? Number(sel.value) : sel.value;
        this._set(key, v);
      });
      lab.appendChild(sel);
      this.inputs.set(key, { inp: sel, kind: 'select' });
      wrap.appendChild(lab);
      return wrap;
    }

    // numerico
    const lab = document.createElement('label');
    lab.className = 'slider';
    const val = document.createElement('b');
    const span = document.createElement('span');
    span.innerHTML = `${meta.label} `;
    span.appendChild(val);
    span.insertAdjacentHTML('beforeend', tag);
    lab.appendChild(span);

    const inp = document.createElement('input');
    inp.type = 'range';
    if (meta.log) {
      inp.min = String(Math.log10(meta.min));
      inp.max = String(Math.log10(meta.max));
      inp.step = '0.01';
    } else {
      inp.min = String(meta.min);
      inp.max = String(meta.max);
      inp.step = String(meta.step ?? 0.01);
    }
    inp.addEventListener('input', () => {
      const raw = Number(inp.value);
      this._set(key, meta.log ? Math.pow(10, raw) : raw);
    });
    lab.appendChild(inp);
    this.inputs.set(key, { inp, kind: 'num', val, meta });
    wrap.appendChild(lab);
    return wrap;
  }

  _set(key, v) {
    this.sim.settings.set(key, v);
    if (key.startsWith('bh.') || key.startsWith('disk.') || key.startsWith('jets.')) {
      this.sim.presetId = 'custom';
      this.sim.applyCustomBlackHole();
      this.markPreset();
    }
    if (key.startsWith('sky.')) this.app.requestSkyRebuild();
    if (key.startsWith('export.')) this._updateEstimate();
    if (key === 'render.resolutionScale') this.app.requestResize();
    if (key === 'render.quality') {
      applyQuality(this.sim.settings, v);
      this.sim.perf.syncFromSettings();
      this.app.requestSkyRebuild();
      this.app.requestResize();
      this.sync('*');
      this.app.toast(QUALITY_PRESETS[v]?.note ?? '', 'info', 7000);
    }
  }

  sync(key) {
    const s = this.sim.settings;
    const keys = key === '*' ? [...this.inputs.keys()] : [key];
    for (const k of keys) {
      const rec = this.inputs.get(k);
      if (!rec) continue;
      const v = s.get(k);
      if (rec.kind === 'bool') rec.inp.checked = !!v;
      else if (rec.kind === 'select') rec.inp.value = String(v);
      else {
        rec.inp.value = String(rec.meta.log ? Math.log10(Math.max(v, rec.meta.min)) : v);
        rec.val.textContent = formatValue(k, v, rec.meta);
      }
    }
  }

  _buildPresets() {
    const host = $('preset-list');
    if (!host) return;
    host.innerHTML = '';
    for (const p of BH_PRESETS) {
      const div = document.createElement('div');
      div.className = 'preset';
      div.dataset.id = p.id;
      div.innerHTML = `<span class="pn">${p.name}</span>`
        + `<span class="pm">${U.sci(p.massSun, 3)} M☉ · a*=${p.spin}</span>`;
      div.title = p.note;
      div.addEventListener('click', () => {
        this.sim.loadPreset(p.id);
        this.app.onPresetChanged(p);
      });
      host.appendChild(div);
    }
    this.markPreset();
  }

  markPreset() {
    document.querySelectorAll('.preset').forEach((el) => {
      el.classList.toggle('active', el.dataset.id === this.sim.presetId);
    });
  }

  _buildNav() {
    const host = $('nav-list');
    if (!host) return;
    this.navHost = host;
    this.refreshNav();
    const cruise = $('sl-cruise');
    if (cruise) {
      cruise.addEventListener('input', () => {
        const b = Math.pow(10, Number(cruise.value));
        this.sim.ship.autopilot.cruise = b * C.c;
        const lbl = $('lbl-cruise');
        if (lbl) lbl.textContent = `${b.toPrecision(3)} c`;
      });
      cruise.dispatchEvent(new Event('input'));
    }
    $('btn-autopilot')?.addEventListener('click', () => {
      if (this.sim.ship.autopilot.active) this.sim.ship.disengageAutopilot();
      else this.sim.engageAutopilot();
      this.refreshNav();
    });
    $('btn-stop')?.addEventListener('click', () => {
      this.sim.ship.disengageAutopilot();
      this.sim.ship.fullStop(this.sim.blackHole, this.sim.universe.bodies);
    });
  }

  refreshNav() {
    const host = this.navHost;
    if (!host) return;
    host.innerHTML = '';
    this.sim.navTargets.forEach((t, i) => {
      const d = this.sim.ship.position.distanceTo(t.position);
      const div = document.createElement('div');
      div.className = 'nav-item' + (i === this.sim.targetIndex ? ' active' : '');
      div.innerHTML = `<span class="nn">${t.name}</span><span class="nd">${U.length(d)}</span>`;
      div.addEventListener('click', () => {
        this.sim.targetIndex = i;
        this.refreshNav();
      });
      host.appendChild(div);
    });
  }

  _buildButtons() {
    $('btn-custom')?.addEventListener('click', () => {
      this.sim.presetId = 'custom';
      this.sim.applyCustomBlackHole();
      this.markPreset();
      this.app.toast('Buraco negro personalizado ativo — ajuste massa e spin na aba "Buraco negro".');
    });
    $('btn-realistic')?.addEventListener('click', () => {
      this.sim.applyProfile('realistic');
      this.app.requestSkyRebuild();
      this.app.toast(PROFILES.realistic.note, 'good');
    });
    $('btn-cinematic')?.addEventListener('click', () => {
      this.sim.applyProfile('cinematic');
      this.app.requestSkyRebuild();
      this.app.toast(PROFILES.cinematic.note, 'info');
    });
    $('btn-save')?.addEventListener('click', () => {
      const ok = this.sim.save.saveLocal() && this.sim.settings.saveLocal();
      this.app.toast(ok ? 'Sessao salva.' : 'Falha ao salvar.', ok ? 'good' : 'crit');
    });
    $('btn-load')?.addEventListener('click', () => {
      const ok = this.sim.save.loadLocal();
      this.app.toast(ok ? 'Sessao carregada.' : 'Nenhuma sessao salva.', ok ? 'good' : 'crit');
      this.sync('*'); this.markPreset();
    });
    $('btn-export')?.addEventListener('click', () => this.sim.save.exportFile());
    $('btn-reset')?.addEventListener('click', () => {
      this.sim.settings.resetDefaults();
      this.sim.loadPreset(this.sim.presetId === 'custom' ? 'sgrA' : this.sim.presetId);
      this.app.requestSkyRebuild();
      this.sync('*');
      this.app.toast('Padroes restaurados.');
    });
  }
}

function optionLabel(key, o) {
  if (key === 'render.quality') return QUALITY_PRESETS[o]?.label ?? o;
  if (key === 'export.format') {
    return { png: 'PNG (sem perdas)', jpeg: 'JPEG', webp: 'WebP', avif: 'AVIF' }[o] ?? o;
  }
  if (key === 'render.tonemap') return ['ACES filmico', 'Reinhard estendido', 'Linear (cientifico)'][o] ?? o;
  if (key === 'render.colorMode') return ['Fisico (corpo negro)', 'Educacional (falsa cor)'][o] ?? o;
  if (key === 'physics.gravityMode') return { newton: 'Newton puro', '1pn': 'Newton + 1PN + Lense-Thirring' }[o] ?? o;
  if (key === 'ui.units') {
    return { auto: 'Automatica', m: 'metro', km: 'quilometro', au: 'UA',
      ly: 'ano-luz', pc: 'parsec', Rs: 'raio solar' }[o] ?? o;
  }
  return String(o);
}

function formatValue(key, v, meta) {
  if (key === 'bh.massSun') return `${U.sci(v, 3)} M☉`;
  if (key === 'disk.eddington') return U.sci(v, 2);
  if (key === 'ship.maxThrust') return `${v < 100 ? v.toFixed(1) : U.sci(v, 3)} m/s² (${(v / 9.80665).toFixed(1)} g)`;
  if (key === 'time.scale') {
    const s = Math.pow(10, v);
    return s >= 1e5 ? `${s.toExponential(1)}×` : `${s.toPrecision(4)}×`;
  }
  if (key === 'render.exposure') return v.toPrecision(3);
  const u = meta.unit ? ` ${meta.unit}` : '';
  const digits = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 ? 2 : 3;
  return `${v.toFixed(digits)}${u}`;
}
