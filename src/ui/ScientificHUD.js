/**
 * ScientificHUD — painel de leitura. So le o estado, nunca o altera.
 * Atualiza a ~15 Hz para nao competir com a renderizacao.
 */

import * as U from '../core/Units.js';
import { C } from '../core/Constants.js';
import { bus } from '../core/EventBus.js';

const $ = (id) => document.getElementById(id);

export class ScientificHUD {
  constructor(sim) {
    this.sim = sim;
    this.acc = 0;
    this.interval = 1 / 15;
    this.visible = true;
    this.el = {};
    for (const id of [
      'k-preset', 'k-mass', 'k-spin', 'k-rs', 'k-rplus', 'k-rph', 'k-isco', 'k-shadow',
      'k-ergo', 'k-omegaH', 'k-thawk',
      'k-eff', 'k-mdot', 'k-lum', 'k-ledd', 'k-tdisk', 'k-band', 'disk-note',
      'k-dist', 'k-disth', 'k-rrg', 'k-coords', 'k-vel', 'k-beta', 'k-gamma', 'k-acc',
      'k-grav', 'k-vorb', 'k-vesc',
      'k-dilat', 'k-dilatg', 'k-dilatv', 'k-z', 'k-tau', 'k-tcoord', 'k-tdiff',
      'k-tidal', 'k-tidalh', 'k-spag', 'k-regime',
      'k-near', 'k-neard', 'k-tscale', 'k-fps',
      'c-mode', 'c-preset', 'c-speed', 'c-throttle', 'c-time',
      'clk-local', 'clk-far', 'clk-local-bar', 'clk-far-bar', 'clk-note',
      'fidelity-text', 'alerts', 'clocks', 'fidelity',
    ]) this.el[id] = $(id);

    // guarda a classe original: set() so acrescenta o modificador de estado
    this._baseClass = {};
    for (const [id, e] of Object.entries(this.el)) {
      if (e) this._baseClass[id] = e.className;
    }

    // container proprio para os alertas de fisica, para nao apagar os avisos
    // temporarios da interface (toasts) que vivem no mesmo #alerts
    this.alertHost = document.createElement('div');
    this.alertHost.style.display = 'contents';
    this.el['alerts']?.appendChild(this.alertHost);

    this._collapsibles();
    bus.on('sim:preset', () => this.forceUpdate());
    bus.on('sim:bhchanged', () => this.forceUpdate());
  }

  _collapsibles() {
    document.querySelectorAll('.collapse').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = document.getElementById(btn.dataset.target);
        if (!t) return;
        t.classList.toggle('collapsed');
        btn.textContent = t.classList.contains('collapsed') ? '+' : '–';
      });
    });
  }

  forceUpdate() { this.acc = this.interval; }

  update(dt) {
    this.acc += dt;
    if (this.acc < this.interval) return;
    this.acc = 0;

    const s = this.sim;
    const bh = s.blackHole;
    const d = s.diagnostics;
    if (!d || !d.bl) return;
    const unit = s.settings.get('ui.units');
    const uf = unit === 'auto' ? null : unit;
    const L = (m) => U.length(m, uf);

    // --- buraco negro ---
    this.set('k-preset', bh.name);
    this.set('k-mass', `${U.sci(bh.mass / C.Msun, 4)} M☉`);
    this.set('k-spin', bh.spin.toFixed(3));
    this.set('k-rs', L(bh.rs));
    this.set('k-rplus', `${L(bh.horizonRadius)}  (${bh.rHorizon.toFixed(3)} r_g)`);
    this.set('k-rph', `${bh.rPhotonPro.toFixed(3)} r_g`);
    this.set('k-isco', `${bh.rIsco.toFixed(3)} r_g  (${L(bh.iscoRadius)})`);
    this.set('k-shadow', `${bh.shadow.mean.toFixed(3)} r_g`);
    this.set('k-ergo', `${bh.rErgoEq.toFixed(3)} r_g`);
    this.set('k-omegaH', bh.omegaH > 0
      ? `${U.sci(bh.horizonSpinRate, 3)} rad/s  (T = ${U.duration(bh.horizonSpinPeriod)})`
      : '0 (sem rotacao)');
    this.set('k-thawk', `${U.sci(bh.hawkingT, 3)} K`);

    // --- disco: numeros ABSOLUTOS, ja que o brilho na tela e normalizado ---
    this.set('k-eff', `${(bh.efficiency * 100).toFixed(2)} %`);
    this.set('k-mdot', `${U.siNumber(bh.mdot, 'kg/s', 3)}  (${U.sci(bh.mdot * C.yr / C.Msun, 3)} M☉/a)`);
    this.set('k-lum', `${U.siNumber(bh.luminosity, 'W', 3)}  (${U.sci(bh.luminosity / C.Lsun, 3)} L☉)`);
    this.set('k-ledd', U.sci(bh.eddingtonRatio, 3),
      bh.eddingtonRatio > 1 ? 'crit' : '');
    this.set('k-tdisk', U.temperature(bh.diskPeakT));
    this.set('k-band', `${bh.diskBand} (${U.siNumber(bh.diskPeakWavelength, 'm', 3)})`,
      bh.diskBand === 'visivel' ? 'good' : '');
    this.set('disk-note',
      bh.diskBand === 'visivel'
        ? 'O disco realmente emite no visivel: a cor na tela e a cor real.'
        : `O pico esta no ${bh.diskBand} — invisivel ao olho. A tela mostra apenas `
          + 'a cauda do espectro que cai no visivel, e o brilho e normalizado pelo '
          + 'proprio pico deste disco (ver README).');

    // --- observador ---
    this.set('k-dist', L(d.distance));
    this.set('k-disth', L(d.toHorizon), d.toHorizon < bh.rg * 3 ? 'crit' : '');
    this.set('k-rrg', d.rRg.toFixed(4));
    this.set('k-coords',
      `r=${d.bl.r.toFixed(2)} θ=${(d.bl.theta * 180 / Math.PI).toFixed(1)}° φ=${(d.bl.phi * 180 / Math.PI).toFixed(1)}°`);
    this.set('k-vel', U.speed(d.speed));
    this.set('k-beta', d.beta.toFixed(6), d.beta > 0.5 ? 'hot' : '');
    this.set('k-gamma', d.gamma.toFixed(6));
    this.set('k-acc', U.accel(d.properAccel));
    this.set('k-grav', U.accel(d.hoverAccel));
    this.set('k-vorb', Number.isFinite(d.orbitalVelocity) ? U.speed(d.orbitalVelocity) : '—');
    this.set('k-vesc', U.speed(d.escapeVelocity));

    // --- relatividade ---
    this.set('k-dilat', fmtDil(d.dilation), d.dilation < 0.5 ? 'hot' : '');
    this.set('k-dilatg', fmtDil(d.dilationGrav));
    this.set('k-dilatv', fmtDil(d.dilationKin));
    this.set('k-z', Number.isFinite(d.redshift) ? d.redshift.toFixed(5) : '∞',
      d.redshift > 1 ? 'hot' : '');
    this.set('k-tau', U.duration(s.ship.properTime));
    this.set('k-tcoord', U.duration(s.time.coordinate));
    this.set('k-tdiff', U.duration(s.time.coordinate - s.ship.properTime),
      s.time.coordinate - s.ship.properTime > 1 ? 'hot' : '');
    this.set('k-tidal', U.accel(d.tidal1m));
    this.set('k-tidalh', U.accel(d.tidalHuman), d.tidalHuman > 5 * C.g0 ? 'crit' : '');
    this.set('k-spag', `${L(d.spagRadius)} ${d.spagOutside ? '(FORA do horizonte)' : '(dentro do horizonte)'}`,
      d.spagOutside ? 'crit' : 'good');
    this.set('k-regime', d.regime === 'gr'
      ? 'Kerr exato (geodesica)' : 'Newton + 1PN');

    // --- sistema ---
    this.set('k-near', d.nearest?.name ?? '—');
    this.set('k-neard', d.nearest ? L(Math.max(d.nearestDistance, 0)) : '—');
    this.set('k-tscale', s.time.label());
    const p = s.perf.report;
    this.set('k-fps', `${p.fps.toFixed(0)} / ${p.maxSteps}${p.degraded ? ' ⤓' : ''}`,
      p.fps < 25 ? 'crit' : p.fps < 45 ? 'hot' : 'good');

    // --- barra inferior ---
    this.set('c-mode', modeLabel(s.mode));
    this.set('c-preset', bh.name);
    this.set('c-speed', U.speed(d.speed));
    this.set('c-throttle', `Throttle ${(s.ship.throttle * 100).toFixed(0)}%${s.ship.autopilot.active ? ' · AUTO' : ''}`);
    this.set('c-time', s.time.label() + (s.time.paused ? ' ⏸' : ''));

    this._updateClocks(d);
    this._updateAlerts();
    this._updateFidelity();
  }

  _updateClocks(d) {
    const on = this.sim.settings.get('ui.clocks');
    this.el['clocks']?.classList.toggle('hidden', !on);
    if (!on) return;
    const s = this.sim;
    this.set('clk-local', U.clock(s.ship.properTime));
    this.set('clk-far', U.clock(s.time.coordinate));
    const ratio = Math.max(d.dilation, 1e-6);
    const bl = this.el['clk-local-bar'], bf = this.el['clk-far-bar'];
    if (bl) bl.style.width = `${(ratio * 100).toFixed(1)}%`;
    if (bf) bf.style.width = '100%';
    const factor = 1 / Math.max(ratio, 1e-9);
    let note;
    if (factor < 1.001) note = 'Praticamente sem diferenca: voce esta longe e devagar.';
    else if (factor < 2) note = `Para cada segundo seu, passam ${factor.toFixed(4)} s la fora.`;
    else note = `Para cada 1 h sua, passam ${U.duration(3600 * factor)} para o observador distante.`;
    this.set('clk-note', note);
  }

  _updateAlerts() {
    const host = this.alertHost;
    if (!host) return;
    const list = this.sim.alerts;
    const key = list.map((a) => a.level + a.text).join('|');
    if (key === this._alertKey) return;
    this._alertKey = key;
    host.innerHTML = '';
    for (const a of list) {
      const div = document.createElement('div');
      div.className = `alert${a.level === 'info' ? ' info' : a.level === 'good' ? ' good' : ''}`;
      div.textContent = a.text;
      host.appendChild(div);
    }
  }

  _updateFidelity() {
    const s = this.sim.settings;
    const el = this.el['fidelity'];
    const txt = this.el['fidelity-text'];
    if (!el || !txt) return;
    const cine = this.sim.settings.profile === 'cinematic';
    const parts = [];
    parts.push(s.get('relativity.lensing')
      ? 'Lente: geodesicas de Kerr [EXATO]' : 'Lente DESLIGADA (comparacao)');
    parts.push('Disco: Shakura-Sunyaev [APROX]');
    if (s.get('render.colorMode') === 1) parts.push('Falsa cor [VISUAL]');
    if (this.sim.blackHole.jetsEnabled) parts.push('Jatos [VISUAL]');
    if (cine) parts.push('CINEMATIC: estetica > precisao');
    txt.textContent = parts.join(' · ');
    el.classList.toggle('cine', cine);
  }

  /** Atualiza texto e (opcionalmente) o modificador de estado, sem perder
   *  a classe original do elemento (ex.: `.chip` da barra inferior). */
  set(id, text, cls = '') {
    const e = this.el[id];
    if (!e) return;
    if (e.textContent !== text) e.textContent = text;
    const base = this._baseClass[id] ?? '';
    const want = cls ? (base ? `${base} ${cls}` : cls) : base;
    if (e.className !== want) e.className = want;
  }
}

function fmtDil(x) {
  if (!Number.isFinite(x)) return '—';
  if (x > 0.9999) return x.toFixed(9);
  if (x > 0.99) return x.toFixed(7);
  return x.toFixed(6);
}

function modeLabel(m) {
  return { free: 'MODO LIVRE', ship: 'MODO NAVE', science: 'MODO CIENTIFICO' }[m] ?? m;
}
