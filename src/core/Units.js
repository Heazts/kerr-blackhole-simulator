/**
 * Formatacao de grandezas fisicas com selecao automatica de unidade.
 * Regra: escolhe a unidade que produz o numero mais legivel (1 <= |x| < 1000).
 */

import { C, LENGTH_UNITS, MASS_UNITS, TIME_UNITS } from './Constants.js';

const SI_PREFIX = [
  [1e24, 'Y'], [1e21, 'Z'], [1e18, 'E'], [1e15, 'P'], [1e12, 'T'],
  [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'],
  [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f'],
];

/** Notacao cientifica compacta, ex.: 4.31e6 */
export function sci(x, digits = 3) {
  if (!isFinite(x)) return x > 0 ? '∞' : (x < 0 ? '−∞' : 'NaN');
  if (x === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(x)));
  const m = x / 10 ** e;
  return `${m.toFixed(digits)}e${e}`;
}

/** Numero com prefixo SI, ex.: 4.31 GW */
export function siNumber(x, unit = '', digits = 3) {
  if (!isFinite(x)) return `${x > 0 ? '∞' : '−∞'} ${unit}`.trim();
  const a = Math.abs(x);
  if (a === 0) return `0 ${unit}`.trim();
  if (a >= 1e27 || a < 1e-15) return `${sci(x, digits)} ${unit}`.trim();
  for (const [f, p] of SI_PREFIX) {
    if (a >= f) return `${fmt(x / f, digits)} ${p}${unit}`.trim();
  }
  return `${sci(x, digits)} ${unit}`.trim();
}

function fmt(v, digits) {
  const a = Math.abs(v);
  const d = a >= 100 ? Math.max(0, digits - 3) : a >= 10 ? Math.max(1, digits - 2) : digits - 1;
  return v.toFixed(Math.max(0, d));
}

/**
 * Comprimento com escolha automatica de unidade astronomica.
 * @param {number} meters
 * @param {string|null} force  chave de LENGTH_UNITS para forcar a unidade
 */
export function length(meters, force = null) {
  if (!isFinite(meters)) return '∞';
  const a = Math.abs(meters);
  if (force && LENGTH_UNITS[force]) {
    const u = LENGTH_UNITS[force];
    return `${fmt(meters / u.factor, 4)} ${u.name}`;
  }
  if (a >= 1e3 * C.pc) return `${fmt(meters / C.pc, 4)} pc`;
  if (a >= 0.5 * C.ly)  return `${fmt(meters / C.ly, 4)} al`;
  if (a >= 0.01 * C.AU) return `${fmt(meters / C.AU, 4)} UA`;
  if (a >= 1e6)         return `${fmt(meters / 1e3, 4)} km`;
  if (a >= 1e3)         return `${fmt(meters / 1e3, 4)} km`;
  if (a < 1e-3)         return siNumber(meters, 'm', 4);
  return `${fmt(meters, 4)} m`;
}

/** Massa com escolha automatica */
export function mass(kg, force = null) {
  if (force && MASS_UNITS[force]) {
    const u = MASS_UNITS[force];
    return `${fmt(kg / u.factor, 4)} ${u.name}`;
  }
  const a = Math.abs(kg);
  if (a >= 1e-2 * C.Msun) return `${fmt(kg / C.Msun, 4)} M☉`;
  if (a >= 1e-2 * C.Mjup) return `${fmt(kg / C.Mjup, 4)} M♃`;
  if (a >= 1e-4 * C.Mearth) return `${fmt(kg / C.Mearth, 4)} M⊕`;
  return siNumber(kg, 'kg', 4);
}

/** Duracao com escolha automatica */
export function duration(seconds, force = null) {
  if (!isFinite(seconds)) return '∞';
  if (force && TIME_UNITS[force]) {
    const u = TIME_UNITS[force];
    return `${fmt(seconds / u.factor, 4)} ${u.name}`;
  }
  const a = Math.abs(seconds);
  if (a >= 1e9 * C.yr) return `${fmt(seconds / (C.yr * 1e9), 4)} Ga`;
  if (a >= 1e6 * C.yr) return `${fmt(seconds / (C.yr * 1e6), 4)} Ma`;
  if (a >= 1e3 * C.yr) return `${fmt(seconds / (C.yr * 1e3), 4)} ka`;
  if (a >= 2 * C.yr)   return `${fmt(seconds / C.yr, 4)} a`;
  if (a >= 2 * C.day)  return `${fmt(seconds / C.day, 4)} d`;
  if (a >= 7200)       return `${fmt(seconds / 3600, 4)} h`;
  if (a >= 120)        return `${fmt(seconds / 60, 4)} min`;
  if (a >= 1e-3)       return `${fmt(seconds, 4)} s`;
  return siNumber(seconds, 's', 4);
}

/** Relogio hh:mm:ss.mmm para os relogios comparativos */
export function clock(seconds) {
  const neg = seconds < 0;
  let s = Math.abs(seconds);
  if (s >= C.yr) {
    const y = Math.floor(s / C.yr);
    const d = Math.floor((s % C.yr) / C.day);
    return `${neg ? '−' : ''}${y} a ${d} d`;
  }
  if (s >= C.day) {
    const d = Math.floor(s / C.day);
    s -= d * C.day;
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${neg ? '−' : ''}${d}d ${p2(h)}:${p2(m)}`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${neg ? '−' : ''}${p2(h)}:${p2(m)}:${sec < 10 ? '0' : ''}${sec.toFixed(3)}`;
}
const p2 = (n) => (n < 10 ? '0' : '') + n;

/** Velocidade: m/s, km/s ou fracao de c */
export function speed(v) {
  const b = Math.abs(v) / C.c;
  if (b >= 0.001) {
    if (b > 0.999) return `${(b).toFixed(9)} c`;
    if (b > 0.99)  return `${(b).toFixed(6)} c`;
    return `${b.toFixed(4)} c`;
  }
  if (Math.abs(v) >= 1e4) return `${fmt(v / 1e3, 4)} km/s`;
  return `${fmt(v, 4)} m/s`;
}

/** Aceleracao em m/s^2 e em g */
export function accel(a) {
  if (Math.abs(a) >= 0.05 * C.g0) return `${fmt(a, 4)} m/s² (${fmt(a / C.g0, 3)} g)`;
  return siNumber(a, 'm/s²', 3);
}

/** Angulo em graus, minutos ou segundos de arco */
export function angle(rad) {
  const deg = rad * 180 / Math.PI;
  const a = Math.abs(deg);
  if (a >= 1) return `${fmt(deg, 4)}°`;
  if (a >= 1 / 60) return `${fmt(deg * 60, 4)}′`;
  if (a >= 1 / 3600) return `${fmt(deg * 3600, 4)}″`;
  return `${sci(deg * 3.6e6, 3)} mas`;
}

/** Temperatura */
export function temperature(K) {
  if (K >= 1e6) return `${sci(K, 3)} K`;
  if (K >= 1e4) return `${Math.round(K / 100) * 100} K`;
  return `${Math.round(K)} K`;
}
