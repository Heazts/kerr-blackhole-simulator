/**
 * Simulacoes transitorias com dominio de validade explicito.
 *
 * TDE: criterio de mare e nuvem balistica Newtoniana [C/D].
 * Binaria: inspiral quadrupolar de Peters--Mathews [C].
 * Merger: somente series de relatividade numerica validadas [A/B]; sem dado,
 *         o estado e `nr-required` e nenhuma animacao e inventada.
 * Ringdown: ajuste do modo Kerr l=m=2,n=0 [B].
 */

import { C, rGrav } from '../core/Constants.js';
import { horizonOuter } from './KerrMetric.js';
import { makeRNG, gaussian } from '../core/MathUtils.js';

export function tidalDisruptionEstimate({
  blackHoleMass, spin = 0, starMass = C.Msun, starRadius = C.Rsun, beta = 1,
}) {
  const rg = rGrav(blackHoleMass);
  const tidalRadius = starRadius * Math.cbrt(blackHoleMass / starMass);
  const pericenter = tidalRadius / Math.max(beta, 1e-6);
  const horizon = horizonOuter(spin) * rg;
  const energySpread = C.G * blackHoleMass * starRadius / (tidalRadius * tidalRadius);
  const mostBoundA = C.G * blackHoleMass / Math.max(2 * energySpread, 1e-30);
  const fallbackTime = 2 * Math.PI * Math.sqrt(mostBoundA ** 3 / (C.G * blackHoleMass));
  const peakFallbackRate = starMass / (3 * fallbackTime);
  return {
    tidalRadius, pericenter, horizon, rg,
    tidalRadiusRg: tidalRadius / rg,
    pericenterRg: pericenter / rg,
    energySpread,
    fallbackTime,
    peakFallbackRate,
    disruptedOutsideHorizon: tidalRadius > horizon,
    directCapture: pericenter <= horizon,
    classification: pericenter <= horizon ? 'captura direta'
      : tidalRadius > horizon ? 'disrupcao de mare' : 'engolida antes da disrupcao',
    fidelity: 'C para o criterio; D para as particulas balisticas',
  };
}

export function fallbackRate(t, estimate) {
  if (t < estimate.fallbackTime) return 0;
  return estimate.peakFallbackRate * Math.pow(t / estimate.fallbackTime, -5 / 3);
}

export class TdeParticleCloud {
  constructor(count = 96) {
    this.count = count;
    this.position = new Float64Array(count * 3);
    this.velocity = new Float64Array(count * 3);
    this.visible = new Float32Array(count * 3);
    this.active = false;
    this.time = 0;
  }

  reset(estimate, seed = 0x544445) {
    this.estimate = estimate;
    this.time = 0;
    this.active = !estimate.directCapture && estimate.disruptedOutsideHorizon;
    const rng = makeRNG(seed);
    const rp = Math.max(estimate.pericenterRg, (estimate.horizon / estimate.rg) * 1.05);
    const spread = estimate.energySpread / C.c2;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      const energy = spread * (2 * (i + 0.5) / this.count - 1);
      const speed = Math.sqrt(Math.max(0, 2 / rp + 2 * energy));
      this.position[k] = rp * (1 + gaussian(rng, 0, 0.012));
      this.position[k + 1] = gaussian(rng, 0, rp * 0.018);
      this.position[k + 2] = gaussian(rng, 0, rp * 0.012);
      this.velocity[k] = gaussian(rng, 0, speed * 0.012);
      this.velocity[k + 1] = speed * (1 + gaussian(rng, 0, 0.008));
      this.velocity[k + 2] = gaussian(rng, 0, speed * 0.018);
    }
    this._publish();
  }

  update(dtSeconds, rg, horizonRg) {
    if (!this.active || dtSeconds <= 0) return;
    let remaining = Math.min(dtSeconds * C.c / rg, 8000);
    let guard = 0;
    while (remaining > 0 && guard++ < 160) {
      const h = Math.min(remaining, 0.12);
      this._leapfrog(h, horizonRg);
      remaining -= h;
      this.time += h;
    }
    this._publish();
  }

  _leapfrog(h, horizonRg) {
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      let x = this.position[k], y = this.position[k + 1], z = this.position[k + 2];
      let r = Math.hypot(x, y, z);
      if (!(r > horizonRg)) continue;
      let f = -0.5 * h / Math.max(r * r * r, 1e-12);
      this.velocity[k] += f * x; this.velocity[k + 1] += f * y; this.velocity[k + 2] += f * z;
      x += h * this.velocity[k]; y += h * this.velocity[k + 1]; z += h * this.velocity[k + 2];
      this.position[k] = x; this.position[k + 1] = y; this.position[k + 2] = z;
      r = Math.hypot(x, y, z);
      f = -0.5 * h / Math.max(r * r * r, 1e-12);
      this.velocity[k] += f * x; this.velocity[k + 1] += f * y; this.velocity[k + 2] += f * z;
    }
  }

  _publish() {
    for (let i = 0; i < this.visible.length; i++) this.visible[i] = this.position[i];
  }
}

export const chirpMass = (m1, m2) => Math.pow(m1 * m2, 3 / 5) / Math.pow(m1 + m2, 1 / 5);

export function binaryInspiral({ m1, m2, frequency, distance }) {
  const Mc = chirpMass(m1, m2);
  const M = m1 + m2;
  const f = Math.max(frequency, 1e-12);
  const x = C.G * Mc / C.c3;
  const dfdt = (96 / 5) * Math.pow(Math.PI, 8 / 3) * Math.pow(x, 5 / 3) * Math.pow(f, 11 / 3);
  const timeToCoalescence = (5 / 256) * Math.pow(x, -5 / 3) * Math.pow(Math.PI * f, -8 / 3);
  const separation = Math.cbrt(C.G * M / Math.pow(Math.PI * f, 2));
  const strain = (4 * Math.pow(C.G * Mc, 5 / 3) * Math.pow(Math.PI * f, 2 / 3))
    / (Math.pow(C.c, 4) * Math.max(distance, 1));
  const iscoFrequency = C.c3 / (Math.pow(6, 1.5) * Math.PI * C.G * M);
  return {
    chirpMass: Mc, dfdt, timeToCoalescence, separation, strain, iscoFrequency,
    phase: f < iscoFrequency ? 'inspiral-pn' : 'nr-required',
    fidelity: f < iscoFrequency ? 'C: quadrupolo, orbita circular lenta' : 'merger bloqueado sem dado NR',
  };
}

/** Ajuste Echeverria/Berti para o modo fundamental l=m=2,n=0. */
export function kerrRingdown220(finalMass, finalSpin) {
  const a = Math.max(0, Math.min(finalSpin, 0.9999));
  const omegaM = 1.5251 - 1.1568 * Math.pow(1 - a, 0.1292);
  const quality = 0.7000 + 1.4187 * Math.pow(1 - a, -0.4990);
  const frequency = omegaM * C.c3 / (2 * Math.PI * C.G * finalMass);
  const dampingTime = quality / (Math.PI * frequency);
  return { frequency, quality, dampingTime, mode: 'l=2,m=2,n=0', fidelity: 'B' };
}

export class NumericalRelativityCatalog {
  constructor() { this.records = new Map(); }

  add(record) {
    if (!record || typeof record.id !== 'string' || typeof record.source !== 'string'
        || !Array.isArray(record.time) || !Array.isArray(record.strain)
        || record.time.length < 8 || record.time.length !== record.strain.length
        || !record.time.every(Number.isFinite) || !record.strain.every(Number.isFinite)) return false;
    this.records.set(record.id, Object.freeze({ ...record }));
    return true;
  }

  get(id) { return this.records.get(id) ?? null; }
  get available() { return this.records.size > 0; }
}

export class TransientSystem {
  constructor(settings) {
    this.settings = settings;
    this.mode = 'none';
    this.cloud = new TdeParticleCloud();
    this.nr = new NumericalRelativityCatalog();
    this.diagnostics = { mode: 'none' };
  }

  update(dt, blackHole) {
    const mode = this.settings.get('events.mode');
    const configKey = [mode, blackHole.mass, blackHole.spin,
      this.settings.get('events.starMassSun'), this.settings.get('events.starRadiusSun'),
      this.settings.get('events.tdeBeta')].join(':');
    if (mode !== this.mode || configKey !== this.configKey) {
      this.mode = mode; this.configKey = configKey; this._reset(blackHole);
    }
    if (mode === 'tde') {
      this.cloud.update(dt, blackHole.rg, blackHole.rHorizon);
      this.diagnostics.fallbackRate = fallbackRate(this.cloud.time * blackHole.rg / C.c, this.diagnostics.estimate);
    } else if (mode === 'binary') {
      this.diagnostics = this._binary();
    }
  }

  _reset(bh) {
    if (this.mode === 'tde') {
      const estimate = tidalDisruptionEstimate({
        blackHoleMass: bh.mass, spin: bh.spin,
        starMass: this.settings.get('events.starMassSun') * C.Msun,
        starRadius: this.settings.get('events.starRadiusSun') * C.Rsun,
        beta: this.settings.get('events.tdeBeta'),
      });
      this.cloud.reset(estimate);
      this.diagnostics = { mode: 'tde', estimate, fallbackRate: 0 };
    } else if (this.mode === 'binary') this.diagnostics = this._binary();
    else { this.cloud.active = false; this.diagnostics = { mode: 'none' }; }
  }

  _binary() {
    const m1 = this.settings.get('events.binaryM1Sun') * C.Msun;
    const m2 = this.settings.get('events.binaryM2Sun') * C.Msun;
    const inspiral = binaryInspiral({
      m1, m2, frequency: this.settings.get('events.gwFrequency'),
      distance: this.settings.get('events.distanceMpc') * 1e6 * C.pc,
    });
    const eta = (m1 * m2) / ((m1 + m2) ** 2);
    const finalMass = (m1 + m2) * (1 - 0.05 * 4 * eta);
    const ringdown = kerrRingdown220(finalMass, this.settings.get('events.finalSpin'));
    return { mode: 'binary', inspiral, ringdown, nrAvailable: this.nr.available };
  }
}
