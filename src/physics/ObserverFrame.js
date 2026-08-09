/**
 * Transformacoes entre a carta pseudo-cartesiana usada pela cena,
 * coordenadas de Boyer-Lindquist e o referencial ortonormal de um ZAMO.
 *
 * Unidades geometrizadas G = c = M = 1. Uma velocidade cartesiana recebida
 * aqui e d(x/r_g)/d(ct/r_g), portanto numericamente igual a v/c.
 *
 * As transformacoes metricas sao exatas fora do horizonte. O mapa espacial
 * pseudo-cartesiano e apenas uma carta esferoidal oblata; ele nao e tratado
 * como uma metrica euclidiana. Seu Jacobiano e usado explicitamente.
 */

import { auxiliary, horizonOuter } from './KerrMetric.js';
import { cartesianToBL } from './KerrGeodesic.js';

const EPS = 1e-12;

export function oblateJacobian(r, theta, phi, a) {
  const P = r * r + a * a;
  const R = Math.sqrt(P);
  const st = Math.sin(theta), ct = Math.cos(theta);
  const cp = Math.cos(phi), sp = Math.sin(phi);
  const Sigma = r * r + a * a * ct * ct;

  const Jr = { x: (r / R) * st * cp, y: (r / R) * st * sp, z: ct };
  const Jh = { x: R * ct * cp, y: R * ct * sp, z: -r * st };
  const Jp = { x: -R * st * sp, y: R * st * cp, z: 0 };
  const hr = Math.sqrt(Math.max(Sigma / P, EPS));
  const hh = Math.sqrt(Math.max(Sigma, EPS));
  const hp = Math.max(R * Math.abs(st), EPS);

  return {
    Jr, Jh, Jp, hr, hh, hp,
    er: scale(Jr, 1 / hr),
    eh: scale(Jh, 1 / hh),
    ep: scale(Jp, 1 / hp),
  };
}

/** d(x,y,z)/dt -> (dr/dt,dtheta/dt,dphi/dt). */
export function cartesianVelocityToBL(v, r, theta, phi, a) {
  const j = oblateJacobian(r, theta, phi, a);
  return {
    r: dot(v, j.Jr) / (j.hr * j.hr),
    theta: dot(v, j.Jh) / (j.hh * j.hh),
    phi: dot(v, j.Jp) / (j.hp * j.hp),
  };
}

/** (dr/dt,dtheta/dt,dphi/dt) -> d(x,y,z)/dt. */
export function blVelocityToCartesian(v, r, theta, phi, a) {
  const j = oblateJacobian(r, theta, phi, a);
  return add3(scale(j.Jr, v.r), scale(j.Jh, v.theta), scale(j.Jp, v.phi));
}

/** Grandezas 3+1 e fatores de escala espaciais do ZAMO. */
export function zamoFrame(r, theta, a) {
  const { Sigma, Delta, A, s2 } = auxiliary(r, theta, a);
  const outside = r > horizonOuter(a) && Delta > 0 && A > 0;
  const alpha = outside ? Math.sqrt(Math.max(Delta * Sigma / A, 0)) : 0;
  return {
    outside,
    alpha,
    omega: A > EPS ? (2 * a * r) / A : 0,
    sqrtGrr: outside ? Math.sqrt(Sigma / Delta) : Infinity,
    sqrtGhh: Math.sqrt(Math.max(Sigma, EPS)),
    sqrtGpp: Math.sqrt(Math.max((A / Sigma) * s2, EPS)),
  };
}

/** Velocidade de coordenada BL -> 3-velocidade fisica medida pelo ZAMO. */
export function coordinateVelocityToZamo(v, r, theta, a) {
  const z = zamoFrame(r, theta, a);
  if (!z.outside || z.alpha <= EPS) return { v: [NaN, NaN, NaN], frame: z };
  return {
    v: [
      z.sqrtGrr * v.r / z.alpha,
      z.sqrtGhh * v.theta / z.alpha,
      z.sqrtGpp * (v.phi - z.omega) / z.alpha,
    ],
    frame: z,
  };
}

/** 3-velocidade fisica medida pelo ZAMO -> velocidade de coordenada BL. */
export function zamoVelocityToCoordinate(v, r, theta, a) {
  const z = zamoFrame(r, theta, a);
  if (!z.outside || z.alpha <= EPS) return { r: NaN, theta: NaN, phi: NaN, frame: z };
  return {
    r: z.alpha * v[0] / z.sqrtGrr,
    theta: z.alpha * v[1] / z.sqrtGhh,
    phi: z.omega + z.alpha * v[2] / z.sqrtGpp,
    frame: z,
  };
}

export function cartesianCoordinateVelocityToZamo(v, r, theta, phi, a) {
  return coordinateVelocityToZamo(cartesianVelocityToBL(v, r, theta, phi, a), r, theta, a);
}

export function zamoVelocityToCartesianCoordinate(v, r, theta, phi, a) {
  return blVelocityToCartesian(zamoVelocityToCoordinate(v, r, theta, a), r, theta, phi, a);
}

/**
 * Contrato unico consumido pelo renderer.
 * `kind=zamo-event` e uma tetrade local de medicao, nao uma orbita simulada.
 */
export function cameraObserverFrame(camera, blackHole) {
  const inv = blackHole.orientation.conjugate();
  const p = camera.position.clone().sub(blackHole.position).applyQuat(inv).mul(1 / blackHole.rg);
  const bl = cartesianToBL(p.x, p.y, p.z, blackHole.spin);
  const basis = oblateJacobian(bl.r, bl.theta, bl.phi, blackHole.spin);

  let beta;
  let kind;
  if (camera.mount === 'orbit') {
    beta = [0, 0, 0];
    kind = 'zamo-event';
  } else {
    const v = camera.velocity.clone().applyQuat(inv).mul(1 / 299792458);
    const local = cartesianCoordinateVelocityToZamo(v, bl.r, bl.theta, bl.phi, blackHole.spin);
    beta = local.v.every(Number.isFinite) ? local.v : [0, 0, 0];
    kind = 'worldline';
  }

  const q = blackHole.orientation;
  const worldBasis = {
    er: vec(basis.er).applyQuat(q),
    eh: vec(basis.eh).applyQuat(q),
    ep: vec(basis.ep).applyQuat(q),
  };
  return { ...bl, beta, basis: worldBasis, kind, zamo: zamoFrame(bl.r, bl.theta, blackHole.spin) };
}

function vec(v) {
  // Evita importar MathUtils aqui e criar um ciclo KerrGeodesic -> ObserverFrame.
  return {
    x: v.x, y: v.y, z: v.z,
    applyQuat(q) {
      const x = this.x, y = this.y, z = this.z;
      const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
      const ix = qw * x + qy * z - qz * y;
      const iy = qw * y + qz * x - qx * z;
      const iz = qw * z + qx * y - qy * x;
      const iw = -qx * x - qy * y - qz * z;
      this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
      this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
      this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
      return this;
    },
  };
}

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const scale = (v, k) => ({ x: v.x * k, y: v.y * k, z: v.z * k });
const add3 = (a, b, c) => ({ x: a.x + b.x + c.x, y: a.y + b.y + c.y, z: a.z + b.z + c.z });
