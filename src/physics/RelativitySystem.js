/**
 * RelativitySystem — relatividade restrita aplicada ao observador,
 * mais utilidades de cor de corpo negro (usadas para converter deslocamento
 * Doppler em cor observada).
 *
 * A relatividade GERAL fica em KerrMetric/KerrGeodesic. Aqui tratamos do que
 * depende apenas da VELOCIDADE do observador no referencial local.
 */

import { C } from '../core/Constants.js';
import { Vec3, clamp } from '../core/MathUtils.js';

export class RelativitySystem {
  constructor() {
    /** efeitos ligaveis/desligaveis para usuarios iniciantes */
    this.enableAberration = true;
    this.enableDoppler = true;
    this.enableBeaming = true;
    this.enableTimeDilation = true;
    /** intensidade 0..1 para atenuar os efeitos (didatico) */
    this.strength = 1.0;
  }

  /** Fator de Lorentz */
  static gamma(beta) {
    const b = clamp(Math.abs(beta), 0, 0.999999999999);
    return 1 / Math.sqrt(1 - b * b);
  }

  /**
   * Aberracao relativistica da LINHA DE VISADA.
   * Dado o versor de visada n no referencial do observador (que se move com
   * beta em relacao ao referencial "estatico"), devolve a linha de visada
   * correspondente no referencial estatico:
   *
   *   cos(psi_s) = (cos(psi_o) - beta) / (1 - beta cos(psi_o))
   *
   * STATUS: EXATO (relatividade restrita).
   */
  aberrate(n, betaVec) {
    const b = betaVec.length();
    if (b < 1e-12 || !this.enableAberration) return n.clone();
    const bs = b * this.strength;
    const u = betaVec.clone().mul(1 / b);
    const mu = clamp(n.dot(u), -1, 1);
    const muS = (mu - bs) / (1 - bs * mu);
    const perp = n.clone().sub(u.clone().mul(mu));
    const lp = perp.length();
    if (lp < 1e-9) return u.clone().mul(Math.sign(muS) || 1);
    const s = Math.sqrt(Math.max(0, 1 - muS * muS));
    return u.clone().mul(muS).addScaled(perp.clone().mul(1 / lp), s).normalize();
  }

  /**
   * Fator Doppler para luz recebida da direcao n (referencial do observador):
   *   D = nu_obs / nu_fonte = gamma (1 + beta . n)
   * Olhar para frente (n paralelo a beta) => blueshift.
   * STATUS: EXATO.
   */
  dopplerFactor(n, betaVec) {
    if (!this.enableDoppler) return 1;
    const b = betaVec.length() * this.strength;
    if (b < 1e-12) return 1;
    const g = RelativitySystem.gamma(b);
    const u = betaVec.clone().mul(1 / betaVec.length());
    return g * (1 + b * clamp(n.dot(u), -1, 1));
  }

  /**
   * Amplificacao de brilho (relativistic beaming): I_obs = D^4 I_fonte
   * para intensidade bolometrica (invariancia de I_nu/nu^3 + integracao).
   * STATUS: EXATO para fonte opticamente fina isotropicamente emissora.
   */
  beamingFactor(D) {
    return this.enableBeaming ? Math.pow(D, 4) : 1;
  }

  /**
   * Soma relativistica de velocidades (colinear ou nao).
   * u' = [ u/gamma + v + (gamma/(gamma+1)) (u.v) v/c^2 ] / (1 + u.v/c^2)
   * STATUS: EXATO.
   */
  static addVelocity(u, v) {
    const c2 = C.c2;
    const vv = v.lengthSq();
    if (vv < 1e-12) return u.clone();
    const g = 1 / Math.sqrt(1 - vv / c2);
    const uv = u.dot(v);
    const den = 1 + uv / c2;
    const term = u.clone().mul(1 / g)
      .add(v)
      .addScaled(v, (g / (g + 1)) * (uv / c2));
    return term.mul(1 / den);
  }

  /**
   * Integracao relativistica da velocidade sob aceleracao PROPRIA a (no
   * referencial instantaneo do corpo), no referencial de coordenadas:
   *
   *   dv/dt = (1/gamma) [ a - (v . a) v / c^2 ]
   *
   * Isso garante |v| < c para qualquer empuxo e qualquer duracao.
   * STATUS: EXATO (relatividade restrita).
   */
  static properAccelToCoordAccel(v, aProper) {
    const b2 = v.lengthSq() / C.c2;
    const g = 1 / Math.sqrt(Math.max(1e-18, 1 - Math.min(b2, 0.999999999999)));
    const va = v.dot(aProper) / C.c2;
    return aProper.clone().sub(v.clone().mul(va)).mul(1 / g);
  }

  /** Distancia propria percorrida por um viajante com aceleracao constante */
  static relativisticTravel(aProper, tCoord) {
    const at = (aProper * tCoord) / C.c;
    const d = (C.c2 / aProper) * (Math.sqrt(1 + at * at) - 1);
    const tau = (C.c / aProper) * Math.asinh(at);
    const v = (aProper * tCoord) / Math.sqrt(1 + at * at);
    return { distance: d, properTime: tau, velocity: v };
  }
}

/* ------------------------------------------------------------------ */
/*  Cor de corpo negro                                                 */
/* ------------------------------------------------------------------ */

/**
 * Cromaticidade CIE 1931 (x, y) do locus planckiano.
 * Aproximacao de Kim et al. (2002), valida de 1667 K a 25000 K.
 * STATUS: APROXIMACAO numerica de uma integral exata (erro < 0.0001 em xy).
 */
export function planckianChromaticity(T) {
  const t = clamp(T, 1667, 25000);
  let x;
  if (t < 4000) {
    x = -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.179910;
  } else {
    x = -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.240390;
  }
  let y;
  if (t < 2222) {
    y = -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683;
  } else if (t < 4000) {
    y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867;
  } else {
    y = 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483;
  }
  return { x, y };
}

/** xyY -> sRGB linear (normalizado para luminancia 1) */
export function chromaticityToLinearRGB(x, y) {
  const Y = 1;
  const X = (Y / Math.max(1e-6, y)) * x;
  const Z = (Y / Math.max(1e-6, y)) * (1 - x - y);
  let r =  3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  let g = -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z;
  let b =  0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;
  // desatura em vez de recortar negativo (fora do gamut sRGB)
  const m = Math.min(r, g, b);
  if (m < 0) { r -= m; g -= m; b -= m; }
  const mx = Math.max(r, g, b, 1e-6);
  return [r / mx, g / mx, b / mx];
}

/** Cor sRGB linear de um corpo negro a temperatura T (normalizada) */
export function blackbodyRGB(T) {
  const { x, y } = planckianChromaticity(T);
  return chromaticityToLinearRGB(x, y);
}

/**
 * Temperatura efetiva a partir do indice de cor B-V (Ballesteros 2012).
 * STATUS: APROXIMACAO empirica (erro tipico ~5% na sequencia principal).
 */
export function bvToTemperature(bv) {
  const b = clamp(bv, -0.4, 2.0);
  return 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
}

/** Lei de Wien: comprimento de onda de pico [m] */
export const wienPeak = (T) => C.b_wien / Math.max(T, 1e-6);

/** Emitancia de corpo negro [W/m^2] */
export const stefanBoltzmann = (T) => C.sigmaSB * T ** 4;
