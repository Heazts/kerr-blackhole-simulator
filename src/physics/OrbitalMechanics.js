/**
 * OrbitalMechanics — elementos keplerianos, montagem de orbitas e
 * previsao de trajetorias.
 *
 * O problema de dois corpos e resolvido exatamente (Kepler); a previsao de
 * trajetoria no campo do buraco negro usa a geodesica exata de Kerr quando
 * o corpo esta perto, e integracao numerica newtoniana/1PN quando esta longe.
 */

import { C } from '../core/Constants.js';
import { Vec3, clamp } from '../core/MathUtils.js';
import { GravitySystem } from './GravitySystem.js';
import * as K from './KerrMetric.js';
import { initState, rk4Step, adaptiveStep, blToCartesian, cartesianToBL,
         zamoBasisCartesian, horizonOuter } from './KerrGeodesic.js';

/* ------------------------------------------------------------------ */
/*  Elementos orbitais keplerianos                                     */
/* ------------------------------------------------------------------ */

export class OrbitalElements {
  /**
   * @param {object} e
   * @param {number} e.a       semieixo maior [m]
   * @param {number} e.e       excentricidade
   * @param {number} e.i       inclinacao [rad]
   * @param {number} e.Omega   longitude do no ascendente [rad]
   * @param {number} e.omega   argumento do periastro [rad]
   * @param {number} e.M0      anomalia media na epoca [rad]
   * @param {number} e.mu      G*(M+m) [m^3/s^2]
   */
  constructor(e) {
    Object.assign(this, { a: 1, e: 0, i: 0, Omega: 0, omega: 0, M0: 0, mu: 1 }, e);
  }

  get period() { return 2 * Math.PI * Math.sqrt(this.a ** 3 / this.mu); }
  get meanMotion() { return Math.sqrt(this.mu / this.a ** 3); }
  get periapsis() { return this.a * (1 - this.e); }
  get apoapsis() { return this.a * (1 + this.e); }
  /** velocidade no periastro / apoastro (vis-viva) */
  speedAt(r) { return Math.sqrt(this.mu * (2 / r - 1 / this.a)); }

  /** Resolve a equacao de Kepler M = E - e sin E (Newton-Raphson) */
  eccentricAnomaly(M) {
    const e = this.e;
    let E = e < 0.8 ? M : Math.PI;
    for (let k = 0; k < 60; k++) {
      const f = E - e * Math.sin(E) - M;
      const fp = 1 - e * Math.cos(E);
      const d = f / fp;
      E -= d;
      if (Math.abs(d) < 1e-14) break;
    }
    return E;
  }

  /** Estado (posicao, velocidade) no instante t [s] */
  stateAt(t) {
    const M = this.M0 + this.meanMotion * t;
    const E = this.eccentricAnomaly(((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
    const e = this.e, a = this.a;
    const cosE = Math.cos(E), sinE = Math.sin(E);
    const r = a * (1 - e * cosE);
    // no plano orbital
    const xo = a * (cosE - e);
    const yo = a * Math.sqrt(1 - e * e) * sinE;
    const Edot = this.meanMotion / (1 - e * cosE);
    const vxo = -a * sinE * Edot;
    const vyo = a * Math.sqrt(1 - e * e) * cosE * Edot;
    return {
      position: this._toInertial(xo, yo),
      velocity: this._toInertial(vxo, vyo),
      r,
    };
  }

  _toInertial(x, y) {
    const co = Math.cos(this.omega), so = Math.sin(this.omega);
    const cO = Math.cos(this.Omega), sO = Math.sin(this.Omega);
    const ci = Math.cos(this.i), si = Math.sin(this.i);
    const x1 = x * co - y * so;
    const y1 = x * so + y * co;
    return new Vec3(
      x1 * cO - y1 * ci * sO,
      x1 * sO + y1 * ci * cO,
      y1 * si,
    );
  }

  /** Constroi elementos a partir de vetores de estado */
  static fromState(pos, vel, mu) {
    const r = pos.length(), v = vel.length();
    const h = pos.cross(vel);
    const hMag = h.length();
    const evec = vel.cross(h).mul(1 / mu).sub(pos.clone().mul(1 / r));
    const e = evec.length();
    const energy = (v * v) / 2 - mu / r;
    const a = Math.abs(energy) > 1e-30 ? -mu / (2 * energy) : Infinity;
    const i = Math.acos(clamp(h.z / hMag, -1, 1));
    const n = new Vec3(-h.y, h.x, 0);
    const nMag = n.length();
    let Omega = nMag > 1e-12 ? Math.acos(clamp(n.x / nMag, -1, 1)) : 0;
    if (n.y < 0) Omega = 2 * Math.PI - Omega;
    let omega = 0;
    if (nMag > 1e-12 && e > 1e-12) {
      omega = Math.acos(clamp(n.dot(evec) / (nMag * e), -1, 1));
      if (evec.z < 0) omega = 2 * Math.PI - omega;
    }
    let nu = 0;
    if (e > 1e-12) {
      nu = Math.acos(clamp(evec.dot(pos) / (e * r), -1, 1));
      if (pos.dot(vel) < 0) nu = 2 * Math.PI - nu;
    }
    const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
    const M0 = E - e * Math.sin(E);
    return new OrbitalElements({ a, e, i, Omega, omega, M0, mu });
  }
}

/* ------------------------------------------------------------------ */
/*  Montagem de orbitas                                                */
/* ------------------------------------------------------------------ */

/**
 * Velocidade necessaria para uma orbita circular newtoniana em torno de um
 * corpo de massa M, no plano perpendicular a `axis`.
 */
export function circularOrbitVelocity(posRel, M, axis = new Vec3(0, 0, 1)) {
  const r = posRel.length();
  if (r < 1e-6) return Vec3.zero();
  const v = Math.sqrt((C.G * M) / r);
  let dir = axis.cross(posRel);
  if (dir.lengthSq() < 1e-20) dir = new Vec3(1, 0, 0).cross(posRel);
  return dir.normalize().mul(v);
}

/**
 * Velocidade de uma orbita circular EQUATORIAL de Kerr, medida no
 * referencial de coordenadas (dx/dt), em m/s.
 * STATUS: EXATO em Kerr.
 */
export function kerrCircularVelocity(bh, posRel) {
  const r = posRel.length();
  const rRg = r / bh.rg;
  if (rRg <= bh.rIsco) return null;    // nao existe orbita circular estavel
  const Om = bh.keplerOmegaSI(r);      // rad/s (tempo de coordenada)
  // direcao tangencial no plano equatorial do buraco negro
  const axis = bh.spinAxis;
  let dir = axis.cross(posRel);
  if (dir.lengthSq() < 1e-20) dir = new Vec3(1, 0, 0).cross(posRel);
  dir.normalize();
  const rho = posRel.rejectFrom(axis).length();  // raio cilindrico
  return dir.mul(Om * rho);
}

/* ------------------------------------------------------------------ */
/*  Previsao de trajetoria                                             */
/* ------------------------------------------------------------------ */

/**
 * Prediz a trajetoria de um corpo massivo no campo do buraco negro
 * usando a GEODESICA TEMPORAL EXATA de Kerr.
 *
 * @returns {{points: Float32Array, status: string, periapsis: number}}
 *          pontos em metros, relativos ao centro do buraco negro,
 *          ja no referencial do MUNDO (com a inclinacao do eixo aplicada).
 */
export function predictKerrTrajectory(bh, posRel, vel, opts = {}) {
  const { steps = 1500, stepScale = 1.4, maxRadius = 1e5 } = opts;

  // mundo -> referencial do buraco negro
  const inv = bh.orientation.conjugate();
  const p = posRel.clone().applyQuat(inv);
  const v = vel.clone().applyQuat(inv);

  const a = bh.spin;
  const rg = bh.rg;
  const { r, theta, phi } = cartesianToBL(p.x / rg, p.y / rg, p.z / rg, a);
  if (r <= horizonOuter(a)) return { points: new Float32Array(0), status: 'inside', periapsis: 0 };

  // 3-velocidade medida pelo ZAMO local (em unidades de c)
  const basis = zamoBasisCartesian(r, theta, phi, a);
  const beta = v.clone().mul(1 / C.c);
  const n = [
    beta.x * basis.er.x + beta.y * basis.er.y + beta.z * basis.er.z,
    beta.x * basis.eh.x + beta.y * basis.eh.y + beta.z * basis.eh.z,
    beta.x * basis.ep.x + beta.y * basis.ep.y + beta.z * basis.ep.z,
  ];
  const sp = Math.hypot(n[0], n[1], n[2]);
  if (sp >= 0.9999999) { const k = 0.9999999 / sp; n[0] *= k; n[1] *= k; n[2] *= k; }

  const s = initState(r, theta, phi, a, n, true);
  const pts = [];
  const rp = horizonOuter(a) * 1.001;
  let status = 'orbit';
  let periapsis = Infinity;

  for (let i = 0; i < steps; i++) {
    const c = blToCartesian(s.r, s.theta, s.phi, a);
    const w = new Vec3(c.x * rg, c.y * rg, c.z * rg).applyQuat(bh.orientation);
    pts.push(w.x, w.y, w.z);
    periapsis = Math.min(periapsis, s.r);
    if (s.r <= rp) { status = 'captured'; break; }
    if (s.r > maxRadius) { status = 'escaped'; break; }
    if (!Number.isFinite(s.r)) { status = 'diverged'; break; }
    rk4Step(s, adaptiveStep(s, stepScale));
  }
  return { points: new Float32Array(pts), status, periapsis: periapsis * rg };
}

/**
 * Previsao de trajetoria no regime de campo fraco (N corpos, Verlet).
 * STATUS: APROXIMACAO — desconsidera perturbacoes futuras dos corpos
 * (as posicoes dos perturbadores sao congeladas durante a previsao).
 */
export function predictNewtonianTrajectory(pos, vel, bodies, gravity, opts = {}) {
  const { steps = 800, dt = 60 } = opts;
  const p = pos.clone(), v = vel.clone();
  const pts = [];
  let acc = gravity.accelerationAt(p, v, bodies);
  for (let i = 0; i < steps; i++) {
    pts.push(p.x, p.y, p.z);
    p.addScaled(v, dt).addScaled(acc, 0.5 * dt * dt);
    const a2 = gravity.accelerationAt(p, v, bodies);
    v.addScaled(acc.clone().add(a2), 0.5 * dt);
    acc = a2;
  }
  return { points: new Float32Array(pts), status: 'ok' };
}

/**
 * Classifica o destino de um corpo em orbita ao redor do buraco negro,
 * comparando com os raios criticos exatos de Kerr.
 */
export function classifyOrbit(bh, posRel, vel) {
  const r = posRel.length() / bh.rg;
  const vEsc = bh.escapeVelocity(posRel.length());
  const speed = vel.length();
  const L = posRel.cross(vel).length() / (bh.rg * C.c);   // momento angular especifico geometrico

  if (r <= bh.rHorizon) return { type: 'dentro', label: 'Dentro do horizonte' };
  if (speed >= vEsc) return { type: 'escape', label: 'Trajetoria de escape' };
  if (r < bh.rIsco) return { type: 'plunge', label: 'Mergulho (abaixo da ISCO)' };
  if (L < 2 * bh.rMarginallyBound / Math.sqrt(bh.rMarginallyBound)) {
    return { type: 'capture', label: 'Captura provavel (L baixo)' };
  }
  return { type: 'bound', label: 'Orbita ligada' };
}

export { GravitySystem, K };
