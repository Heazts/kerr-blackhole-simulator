/**
 * Modelos radiais de acrecao separados da geometria de Kerr.
 *
 * `novikovThorneProfile` implementa a forma integral de conservacao de
 * Page--Thorne para orbitas circulares equatoriais com torque nulo na ISCO:
 *
 * F(r) = - Mdot/(4 pi r) * Omega_,r/(E-Omega L)^2
 *        * integral_rin^r (E-Omega L) L_,r dr.
 *
 * O vetor devolvido e normalizado apenas para transporte para a GPU. A
 * temperatura e a luminosidade absolutas continuam sendo calculadas em SI
 * por BlackHole. O modelo RIAF abaixo e uma parametrizacao educacional, nao
 * uma solucao GRMHD.
 */

import {
  circularAngularMomentum, circularEnergy, isco, keplerOmega,
} from './KerrMetric.js';

export const DISK_MODELS = Object.freeze({
  thin: { code: 0, label: 'Disco fino Newtoniano', fidelity: 'C' },
  nt: { code: 1, label: 'Novikov–Thorne / Page–Thorne', fidelity: 'B' },
  riaf: { code: 2, label: 'RIAF opticamente fino', fidelity: 'C' },
  cinematic: { code: 3, label: 'Disco cinematografico', fidelity: 'E' },
});

export function thinDiskFluxShape(r, rin) {
  if (!(r > rin)) return 0;
  return 1.5 * (1 - Math.sqrt(rin / r)) / (r * r * r);
}

export function novikovThorneProfile(a, prograde = true, rin = null, rout = 80, samples = 64) {
  const r0 = Math.max(rin ?? isco(a, prograde), isco(a, prograde));
  const r1 = Math.max(rout, r0 * 1.001);
  const n = Math.max(8, samples | 0);
  const log0 = Math.log(r0), log1 = Math.log(r1);
  const radius = new Float64Array(n);
  const integrand = new Float64Array(n);
  const integral = new Float64Array(n);
  const flux = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const r = Math.exp(log0 + (log1 - log0) * i / (n - 1));
    radius[i] = r;
    const E = circularEnergy(r, a, prograde);
    const L = circularAngularMomentum(r, a, prograde);
    const Om = keplerOmega(r, a, prograde);
    const dL = derivative((x) => circularAngularMomentum(x, a, prograde), r, r0);
    integrand[i] = Number.isFinite(E + L + Om + dL) ? (E - Om * L) * dL : 0;
    if (i > 0) {
      const dr = radius[i] - radius[i - 1];
      integral[i] = integral[i - 1] + 0.5 * dr * (integrand[i] + integrand[i - 1]);
    }
  }

  let peak = 0;
  for (let i = 1; i < n; i++) {
    const r = radius[i];
    const E = circularEnergy(r, a, prograde);
    const L = circularAngularMomentum(r, a, prograde);
    const Om = keplerOmega(r, a, prograde);
    const dOm = derivative((x) => keplerOmega(x, a, prograde), r, r0);
    // Esta normalizacao coincide no campo fraco com
    // F -> (3 Mdot / 8 pi r^3)(1-sqrt(rin/r)).
    const f = (-dOm) * integral[i] / (r * Math.max((E - Om * L) ** 2, 1e-20));
    flux[i] = Math.max(0, Number.isFinite(f) ? f : 0);
    peak = Math.max(peak, flux[i]);
  }

  const normalized = new Float32Array(n);
  for (let i = 0; i < n; i++) normalized[i] = peak > 0 ? flux[i] / peak : 0;
  return { radius, flux, normalized, rin: r0, rout: r1, logMin: log0, logMax: log1, peak };
}

/** Razao relativistica F_NT/F_Newton, util para fixtures de limite fraco. */
export function novikovThorneCorrection(r, a, prograde = true, samples = 512) {
  const rin = isco(a, prograde);
  if (!(r > rin)) return 0;
  const p = novikovThorneProfile(a, prograde, rin, r, samples);
  const f = p.flux[p.flux.length - 1];
  return f / Math.max(thinDiskFluxShape(r, rin), 1e-30);
}

export function riafState(r, rin, mdotEdd = 1e-4) {
  const x = Math.max(r / Math.max(rin, 1e-6), 1);
  return {
    electronTemperature: 1e10 * Math.pow(x, -0.5),
    densityShape: Math.pow(x, -1.5),
    scaleHeightOverR: 0.35,
    opticallyThin: true,
    radiativeEfficiency: Math.min(0.1, 10 * Math.max(mdotEdd, 0)),
  };
}

export function diskBandCompatibility(model, band, instrument = 'none') {
  if (instrument === 'eht2017' && (model !== 'riaf' || band !== 'eht230')) {
    return { compatible: false, reason: 'EHT 230 GHz requer o modelo RIAF e a banda 230 GHz.' };
  }
  if (band === 'eht230' && model !== 'riaf') {
    return { compatible: false, reason: 'A visualizacao 230 GHz so e habilitada para RIAF.' };
  }
  return { compatible: true, reason: '' };
}

function derivative(fn, r, lower) {
  const h = Math.max(1e-5, r * 2e-5);
  const lo = Math.max(lower * (1 + 1e-9), r - h);
  const hi = r + h;
  if (hi === lo) return 0;
  return (fn(hi) - fn(lo)) / (hi - lo);
}
