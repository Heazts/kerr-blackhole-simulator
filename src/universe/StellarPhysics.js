/**
 * Fisica estelar: classificacao espectral, relacoes massa-luminosidade-raio,
 * cor e tempo de vida.
 *
 * FIDELIDADE: [APROXIMADO] — sao relacoes empiricas de sequencia principal
 * (Zero-Age Main Sequence) com erro tipico de 10-20%. Gigantes, anas brancas
 * e estrelas de neutrons usam parametros tabelados tipicos.
 */

import { C } from '../core/Constants.js';
import { blackbodyRGB } from '../physics/RelativitySystem.js';
import { makeRNG, gaussian, clamp } from '../core/MathUtils.js';

/** Classes espectrais da sequencia principal: faixa de temperatura efetiva */
export const SPECTRAL_CLASSES = [
  { cls: 'O', tMin: 30000, tMax: 55000, mMin: 16,   mMax: 90,   frac: 0.0000003 },
  { cls: 'B', tMin: 10000, tMax: 30000, mMin: 2.1,  mMax: 16,   frac: 0.0013 },
  { cls: 'A', tMin: 7500,  tMax: 10000, mMin: 1.4,  mMax: 2.1,  frac: 0.006 },
  { cls: 'F', tMin: 6000,  tMax: 7500,  mMin: 1.04, mMax: 1.4,  frac: 0.030 },
  { cls: 'G', tMin: 5200,  tMax: 6000,  mMin: 0.8,  mMax: 1.04, frac: 0.076 },
  { cls: 'K', tMin: 3700,  tMax: 5200,  mMin: 0.45, mMax: 0.8,  frac: 0.121 },
  { cls: 'M', tMin: 2400,  tMax: 3700,  mMin: 0.08, mMax: 0.45, frac: 0.765 },
];

/** Relacao massa-luminosidade da sequencia principal (partida em faixas) */
export function mainSequenceLuminosity(Msun) {
  const m = Math.max(0.05, Msun);
  if (m < 0.43) return 0.23 * m ** 2.3;
  if (m < 2) return m ** 4;
  if (m < 55) return 1.4 * m ** 3.5;
  return 32000 * m;
}

/** Relacao massa-raio da sequencia principal */
export function mainSequenceRadius(Msun) {
  const m = Math.max(0.05, Msun);
  return m < 1 ? m ** 0.8 : m ** 0.57;
}

/** Temperatura efetiva a partir de L e R (lei de Stefan-Boltzmann) */
export function effectiveTemperature(Lsun, Rsun) {
  const L = Lsun * C.Lsun;
  const R = Rsun * C.Rsun;
  return Math.pow(L / (4 * Math.PI * R * R * C.sigmaSB), 0.25);
}

/** Tempo de vida na sequencia principal [s] */
export function mainSequenceLifetime(Msun) {
  return 1e10 * C.yr * (Msun / mainSequenceLuminosity(Msun));
}

/** Classe espectral a partir da temperatura efetiva */
export function classify(T) {
  if (T >= 30000) return 'O';
  if (T >= 10000) return 'B';
  if (T >= 7500) return 'A';
  if (T >= 6000) return 'F';
  if (T >= 5200) return 'G';
  if (T >= 3700) return 'K';
  return 'M';
}

/** Subclasse numerica 0-9 dentro da classe */
export function subclass(T) {
  const c = SPECTRAL_CLASSES.find((s) => s.cls === classify(T));
  if (!c) return 5;
  const f = (c.tMax - T) / (c.tMax - c.tMin);
  return Math.max(0, Math.min(9, Math.round(f * 9)));
}

/** Classe de luminosidade aproximada a partir do raio */
export function luminosityClass(Rsun, Lsun) {
  if (Rsun < 0.02) return 'D';        // ana branca
  if (Rsun > 100) return 'I';         // supergigante
  if (Rsun > 10) return 'III';        // gigante
  if (Rsun > 2.5 && Lsun > 30) return 'IV';
  return 'V';
}

export function spectralLabel(star) {
  const c = classify(star.temperature);
  const s = subclass(star.temperature);
  const l = luminosityClass(star.radius / C.Rsun, star.luminosity / C.Lsun);
  return `${c}${s} ${l}`;
}

/** Tipos exoticos com parametros tipicos */
export const EXOTIC = {
  whiteDwarf: () => ({
    kind: 'white-dwarf', massSun: 0.6, radiusSun: 0.013, temperature: 12000,
    label: 'Ana branca',
  }),
  neutronStar: () => ({
    kind: 'neutron-star', massSun: 1.4, radiusSun: 1.72e-5, temperature: 600000,
    label: 'Estrela de neutrons',
  }),
  redGiant: () => ({
    kind: 'red-giant', massSun: 1.2, radiusSun: 45, temperature: 3600,
    label: 'Gigante vermelha',
  }),
  blueSupergiant: () => ({
    kind: 'blue-supergiant', massSun: 25, radiusSun: 30, temperature: 22000,
    label: 'Supergigante azul',
  }),
};

/**
 * Sorteia uma estrela da sequencia principal seguindo aproximadamente a
 * funcao de massa inicial de Kroupa (com corte em 0.08 e 60 M☉).
 */
export function randomMainSequenceStar(rng = Math.random) {
  const u = rng();
  // amostragem por lei de potencia partida: dN/dM ~ M^-1.3 (<0.5) e M^-2.3 (>0.5)
  let m;
  if (u < 0.62) {
    m = 0.08 * Math.pow(0.5 / 0.08, rng() ** (1 / 0.7));
  } else {
    m = 0.5 * Math.pow(60 / 0.5, 1 - Math.pow(rng(), 1 / 1.3));
    m = clamp(m, 0.5, 60);
  }
  const L = mainSequenceLuminosity(m);
  const R = mainSequenceRadius(m);
  const T = effectiveTemperature(L, R);
  const age = rng() * Math.min(mainSequenceLifetime(m), 10e9 * C.yr);
  return {
    massSun: m,
    radiusSun: R,
    luminositySun: L,
    temperature: T,
    ageSeconds: age,
    color: blackbodyRGB(T),
  };
}

/** Zona habitavel conservadora (fluxo entre 1.1 e 0.35 do solar) [m] */
export function habitableZone(Lsun) {
  return {
    inner: Math.sqrt(Lsun / 1.1) * C.AU,
    outer: Math.sqrt(Lsun / 0.35) * C.AU,
  };
}

/** Raio de sublimacao de graos (limite interno de discos) [m] */
export function dustSublimationRadius(Lsun, Tsub = 1500) {
  return Math.sqrt((Lsun * C.Lsun) / (16 * Math.PI * C.sigmaSB * Tsub ** 4));
}

/** Temperatura de equilibrio de um planeta [K] */
export function equilibriumTemperature(Lsun, distance, albedo = 0.3) {
  const L = Lsun * C.Lsun;
  return Math.pow((L * (1 - albedo)) / (16 * Math.PI * C.sigmaSB * distance ** 2), 0.25);
}

export { blackbodyRGB, makeRNG, gaussian };
