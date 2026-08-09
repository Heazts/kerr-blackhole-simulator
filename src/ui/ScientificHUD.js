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
      'k-event', 'k-event-main', 'k-event-secondary', 'k-event-validity', 'k-event-nr',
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
        const collapsed = t.classList.contains('collapsed');
        btn.textContent = collapsed ? '+' : '–';
        btn.setAttribute('aria-expanded', String(!collapsed));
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
    const diskModel = s.settings.get('disk.model') ?? bh.diskModel;
    const instrument = s.settings.get('disk.instrument');
    const band = s.settings.get('disk.band');
    const incompatible = instrument === 'eht2017' && (diskModel !== 'riaf' || band !== 'eht230');
    this.set('disk-note', incompatible
      ? 'INCOMPATIVEL: EHT 2017 exige RIAF + 230 GHz; o renderer voltou a bolometrico.'
      : diskModel === 'riaf'
        ? 'RIAF [C]: plasma quente, geometria espessa e opticamente fina parametrizados; nao e GRMHD.'
      : bh.diskBand === 'visivel'
        ? 'O pico esta no visivel; a tela usa corpo negro RGB aproximado, exposicao e tonemapping.'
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
    const eventObserver = d.observerKind === 'zamo-event';
    this.set('k-tau', eventObserver ? '— (evento local)' : U.duration(s.ship.properTime));
    this.set('k-tcoord', U.duration(s.time.coordinate));
    this.set('k-tdiff', eventObserver ? '—' : U.duration(s.time.coordinate - s.ship.properTime),
      !eventObserver && s.time.coordinate - s.ship.properTime > 1 ? 'hot' : '');
    this.set('k-tidal', U.accel(d.tidal1m));
    this.set('k-tidalh', U.accel(d.tidalHuman), d.tidalHuman > 5 * C.g0 ? 'crit' : '');
    this.set('k-spag', `${L(d.spagRadius)} ${d.spagOutside ? '(FORA do horizonte)' : '(dentro do horizonte)'}`,
      d.spagOutside ? 'crit' : 'good');
    this.set('k-regime', d.regime === 'gr'
      ? 'Kerr RK4; tetrade ZAMO explicita'
      : d.regime === 'zamo-event' ? 'Tetrade ZAMO local (evento ancorado)'
        : 'Newton + 1PN (aprox.)');

    // --- sistema ---
    this.set('k-near', d.nearest?.name ?? '—');
    this.set('k-neard', d.nearest ? L(Math.max(d.nearestDistance, 0)) : '—');
    this.set('k-tscale', s.time.label() + (d.timeStepLimited ? ' (limitado)' : ''));
    const p = s.perf.report;
    const gt = s.renderTelemetry;
    const gpu = gt?.gpuMs != null ? ` · GPU ${gt.gpuMs.toFixed(1)} ms` : ' · GPU n/d';
    const mem = gt ? ` · ≥${gt.estimatedVramMB.toFixed(0)} MiB` : '';
    this.set('k-fps', `${p.fps.toFixed(0)} · ${p.maxSteps}/${p.configuredMaxSteps} · ${p.resolutionScale.toFixed(2)}×${gpu}${mem}${p.degraded ? ' ⤓' : ''}`,
      p.fps < 25 ? 'crit' : p.fps < 45 ? 'hot' : 'good');

    this._updateTransient();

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
    const eventObserver = d.observerKind === 'zamo-event';
    this.set('clk-local', eventObserver ? 'EVENTO LOCAL' : U.clock(s.ship.properTime));
    this.set('clk-far', U.clock(s.time.coordinate));
    const ratio = Math.max(d.dilation, 1e-6);
    const bl = this.el['clk-local-bar'], bf = this.el['clk-far-bar'];
    if (bl) bl.style.width = `${(ratio * 100).toFixed(1)}%`;
    if (bf) bf.style.width = '100%';
    const factor = 1 / Math.max(ratio, 1e-9);
    let note;
    if (eventObserver) note = 'A camera cientifica e uma tetrade ZAMO local; ela nao acumula uma linha de mundo.';
    else if (factor < 1.001) note = 'Praticamente sem diferenca: voce esta longe e devagar.';
    else if (factor < 2) note = `Para cada segundo seu, passam ${factor.toFixed(4)} s la fora.`;
    else note = `Para cada 1 h sua, passam ${U.duration(3600 * factor)} para o observador distante.`;
    this.set('clk-note', note);
  }

  _updateTransient() {
    const t = this.sim.transients.diagnostics;
    if (t.mode === 'tde') {
      const e = t.estimate;
      this.set('k-event', `TDE balistico [C/D] — ${e.classification}`);
      this.set('k-event-main', `r_t = ${e.tidalRadiusRg.toFixed(2)} r_g`);
      this.set('k-event-secondary', `t_min = ${U.duration(e.fallbackTime)} · Ṁ = ${U.siNumber(t.fallbackRate, 'kg/s', 3)}`);
      this.set('k-event-validity', e.fidelity);
      this.set('k-event-nr', 'Nao se aplica');
    } else if (t.mode === 'binary') {
      const i = t.inspiral, r = t.ringdown;
      this.set('k-event', 'Binaria compacta + GW');
      this.set('k-event-main', `h ≈ ${U.sci(i.strain, 3)} · t_c = ${U.duration(i.timeToCoalescence)}`);
      this.set('k-event-secondary', `f_220 = ${U.siNumber(r.frequency, 'Hz', 3)} · τ = ${U.duration(r.dampingTime)}`);
      this.set('k-event-validity', i.fidelity);
      this.set('k-event-nr', t.nrAvailable ? 'Dataset validado carregado' : 'BLOQUEADO — dataset NR ausente', t.nrAvailable ? 'good' : 'hot');
      this._drawWaveform();
    } else {
      this.set('k-event', 'Desligado');
      for (const id of ['k-event-main', 'k-event-secondary', 'k-event-validity', 'k-event-nr']) this.set(id, '—');
    }
  }

  _drawWaveform() {
    const c = document.getElementById('gw-waveform');
    const x = c?.getContext('2d');
    if (!x) return;
    const w = c.width, h = c.height, mid = h * 0.5;
    x.clearRect(0, 0, w, h); x.fillStyle = '#020711'; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(80,180,255,.18)'; x.beginPath(); x.moveTo(0, mid); x.lineTo(w, mid); x.stroke();
    x.strokeStyle = '#55cfff'; x.lineWidth = 2; x.beginPath();
    for (let p = 0; p <= 0.56; p += 0.002) {
      const xx = p * w, amp = 7 + 45 * p * p, phase = 28 * p + 155 * p * p * p;
      const yy = mid - amp * Math.sin(phase);
      if (p === 0) x.moveTo(xx, yy); else x.lineTo(xx, yy);
    }
    x.stroke();
    x.fillStyle = 'rgba(255,170,60,.12)'; x.fillRect(w * 0.56, 0, w * 0.18, h);
    x.fillStyle = '#ffb657'; x.font = '18px sans-serif'; x.fillText('MERGER: NR REQUIRED', w * 0.565, 24);
    x.strokeStyle = '#ff8a55'; x.beginPath();
    for (let p = 0.74; p <= 1; p += 0.002) {
      const q = (p - 0.74) / 0.26, xx = p * w;
      const yy = mid - 50 * Math.exp(-4.2 * q) * Math.sin(45 * q);
      if (p === 0.74) x.moveTo(xx, yy); else x.lineTo(xx, yy);
    }
    x.stroke();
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
      ? 'Lente: Kerr RK4 [B]' : 'Lente DESLIGADA (comparacao)');
    parts.push('Observador/tetrad ZAMO [B]');
    const dm = s.get('disk.model');
    parts.push(dm === 'nt' ? 'Disco Page–Thorne [B/C]' : dm === 'riaf' ? 'RIAF parametrico [C]' : dm === 'cinematic' ? 'Disco [VISUAL]' : 'Disco fino Newtoniano [C]');
    if (this.sim.perf.report.accuracyDegraded) parts.push('ORCAMENTO GEODESICO REDUZIDO');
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
  return { free: 'MODO LIVRE', ship: 'MODO NAVE', science: 'MODO OBSERVADOR' }[m] ?? m;
}
