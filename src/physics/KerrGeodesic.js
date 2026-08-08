/**
 * Integrador de geodesicas de Kerr — formulacao hamiltoniana.
 *
 *   H = (1/2) g^{mu nu} p_mu p_nu
 *   H = 0    para fotons (geodesica nula)
 *   H = -1/2 para particulas massivas (p_mu p^mu = -m^2, com m = 1)
 *
 *   dx^mu/dlambda = dH/dp_mu ;   dp_mu/dlambda = -dH/dx^mu
 *
 * Como a metrica nao depende de t nem de phi, p_t = -E e p_phi = L sao
 * constantes exatas do movimento. Restam apenas quatro equacoes acopladas
 * (r, theta, p_r, p_theta), integradas com Runge-Kutta 4 e passo adaptativo.
 *
 * A constante de Carter Q = p_theta^2 + cos^2(theta)[a^2(m^2 - E^2) + L^2/sin^2(theta)]
 * tambem e conservada e serve como diagnostico de erro numerico (ver tests/).
 *
 * STATUS: as equacoes sao EXATAS; o erro e puramente numerico (O(h^4) por passo).
 *
 * Unidades: geometrizadas, G = c = M = 1 (ver KerrMetric.js).
 */

import { inverseMetric, inverseMetricDerivatives, metric, zamo, horizonOuter, auxiliary } from './KerrMetric.js';

/* ------------------------------------------------------------------ */
/*  Conversao Boyer-Lindquist <-> pseudo-cartesiana                     */
/*  (mapa esferoidal oblato: o mesmo usado nas coordenadas de           */
/*   Kerr-Schild; reduz ao esferico usual quando a -> 0 ou r >> a)      */
/* ------------------------------------------------------------------ */

export function blToCartesian(r, theta, phi, a) {
  const R = Math.sqrt(r * r + a * a);
  const st = Math.sin(theta);
  return { x: R * st * Math.cos(phi), y: R * st * Math.sin(phi), z: r * Math.cos(theta) };
}

export function cartesianToBL(x, y, z, a) {
  const rho2 = x * x + y * y + z * z;
  const a2 = a * a;
  const d = rho2 - a2;
  const r2 = 0.5 * (d + Math.sqrt(Math.max(0, d * d + 4 * a2 * z * z)));
  const r = Math.sqrt(Math.max(1e-12, r2));
  const theta = Math.acos(Math.max(-1, Math.min(1, z / r)));
  const phi = Math.atan2(y, x);
  return { r, theta, phi };
}

/**
 * Triade ortonormal ZAMO expressa em componentes pseudo-cartesianas.
 * Usada para traduzir a orientacao "cartesiana" da camera/nave para o
 * referencial local do espaco-tempo curvo.
 *
 * STATUS: APROXIMACAO no alinhamento angular — o mergulho pseudo-cartesiano
 * nao e isometrico. O erro relativo e O(r_g/r) na orientacao dos eixos e
 * some completamente para r >> r_g. As magnitudes fisicas (energia, momento)
 * sao exatas porque vem da metrica.
 */
export function zamoBasisCartesian(r, theta, phi, a) {
  const R = Math.sqrt(r * r + a * a);
  const st = Math.sin(theta), ct = Math.cos(theta);
  const cp = Math.cos(phi), sp = Math.sin(phi);

  // vetores da base coordenada em componentes cartesianas
  const dr = { x: (r / R) * st * cp, y: (r / R) * st * sp, z: ct };
  const dh = { x: R * ct * cp, y: R * ct * sp, z: -r * st };
  const dp = { x: -R * st * sp, y: R * st * cp, z: 0 };

  return { er: norm(dr), eh: norm(dh), ep: norm(dp) };
}

function norm(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/* ------------------------------------------------------------------ */
/*  Estado e condicoes iniciais                                        */
/* ------------------------------------------------------------------ */

/**
 * Constroi o estado de uma geodesica a partir de:
 *  - posicao BL (r, theta, phi)
 *  - direcao/velocidade medida no referencial ortonormal do ZAMO local
 *
 * @param {number[]} n  para foton: LINHA DE VISADA unitaria (nr, nth, nph)
 *                      para massivo: 3-velocidade v/c com |v| < 1
 * @param {boolean} massive
 * @param {boolean} backward  ray tracing reverso (fotons que CHEGAM na camera)
 *
 * SOBRE O SENTIDO DO TRACADO (detalhe que muda a fisica em Kerr):
 * um foton que CHEGA da direcao de visada n tem momento espacial ao longo
 * de -n, ou seja  p^mu = e_that^mu - n^i e_ihat^mu.  Sua historia passada e
 * obtida integrando o parametro afim para TRAS.
 *
 * Em Schwarzschild da na mesma tracar o foton "emitido pela camera" ao longo
 * de +n, porque t -> -t e simetria da metrica. Em KERR NAO E: seria preciso
 * inverter tambem phi (ou o sinal de a). Usar a convencao errada espelha o
 * arraste de referencial e inverte o Doppler do disco. Por isso `backward`
 * existe e e sempre usado para raios de camera.
 */
export function initState(r, theta, phi, a, n, massive = false, backward = false) {
  const z = zamo(r, theta, a);
  const g = metric(r, theta, a);

  const sgn = backward ? -1 : 1;
  let gamma = 1;
  const nr = n[0] * sgn, nh = n[1] * sgn, np = n[2] * sgn;
  if (massive) {
    const v2 = nr * nr + nh * nh + np * np;
    gamma = 1 / Math.sqrt(Math.max(1e-12, 1 - Math.min(v2, 0.999999999999)));
  }

  // p^mu (ou u^mu) = gamma * [ e_that + n^i e_ihat ]
  const ut = gamma / z.alpha;
  const uph = gamma * (z.omega / z.alpha + np * z.ep);
  const ur = gamma * nr * z.er;
  const uh = gamma * nh * z.eh;

  // baixa os indices
  const p_t = g.tt * ut + g.tp * uph;
  const p_ph = g.tp * ut + g.pp * uph;
  const p_r = g.rr * ur;
  const p_th = g.hh * uh;

  return {
    r, theta, phi, t: 0,
    pr: p_r, pth: p_th,
    E: -p_t, L: p_ph,
    a, massive, backward,
    lambda: 0,
    mu2: massive ? 1 : 0,   // m^2
  };
}

/**
 * Operacao inversa de initState: extrai a 3-velocidade medida pelo ZAMO local,
 * o fator de Lorentz relativo a ele e dt/dtau (que E a dilatacao temporal
 * total do observador em relacao ao infinito).
 */
export function stateToLocalVelocity(s) {
  const { r, theta, a } = s;
  const ig = inverseMetric(r, theta, a);
  const ut  = -ig.tt * s.E + ig.tp * s.L;      // dt/dlambda
  const ur  =  ig.rr * s.pr;
  const uth =  ig.hh * s.pth;
  const uph = -ig.tp * s.E + ig.pp * s.L;

  const z = zamo(r, theta, a);
  const { Sigma, Delta, A, s2 } = auxiliary(r, theta, a);
  const gamma = z.alpha * ut;                   // Lorentz relativo ao ZAMO

  const urh  = ur * Math.sqrt(Math.max(Sigma / Delta, 0));
  const uthh = uth * Math.sqrt(Sigma);
  const uphh = (uph - z.omega * ut) * Math.sqrt(A / Sigma) * Math.sqrt(Math.max(s2, 0));

  const g = Math.max(gamma, 1e-9);
  return {
    v: [urh / g, uthh / g, uphh / g],
    gamma,
    dtdtau: ut,              // para massivos, lambda = tau
    dtaudt: ut > 0 ? 1 / ut : 0,
  };
}

/** Constante de Carter (diagnostico de conservacao) */
export function carterConstant(s) {
  const ct = Math.cos(s.theta), st = Math.sin(s.theta);
  const s2 = Math.max(1e-12, st * st);
  return s.pth * s.pth + ct * ct * (s.a * s.a * (s.mu2 - s.E * s.E) + (s.L * s.L) / s2);
}

/** Valor do hamiltoniano (deve ser 0 para fotons, -1/2 para massivos) */
export function hamiltonian(s) {
  const ig = inverseMetric(s.r, s.theta, s.a);
  return 0.5 * (
    ig.tt * s.E * s.E - 2 * ig.tp * s.E * s.L + ig.pp * s.L * s.L
    + ig.rr * s.pr * s.pr + ig.hh * s.pth * s.pth
  );
}

/* ------------------------------------------------------------------ */
/*  Lado direito das equacoes de Hamilton                              */
/* ------------------------------------------------------------------ */

function derivs(r, theta, pr, pth, E, L, a, out) {
  const ig = inverseMetric(r, theta, a);
  const d = inverseMetricDerivatives(r, theta, a);

  out.dr = ig.rr * pr;
  out.dth = ig.hh * pth;
  out.dphi = -ig.tp * E + ig.pp * L;
  out.dt = -ig.tt * E + ig.tp * L;

  const E2 = E * E, EL = E * L, L2 = L * L, pr2 = pr * pr, pth2 = pth * pth;
  out.dpr = -0.5 * (d.r.tt * E2 - 2 * d.r.tp * EL + d.r.pp * L2 + d.r.rr * pr2 + d.r.hh * pth2);
  out.dpth = -0.5 * (d.th.tt * E2 - 2 * d.th.tp * EL + d.th.pp * L2 + d.th.rr * pr2 + d.th.hh * pth2);
  return out;
}

const _k = [{}, {}, {}, {}];

/** Um passo de Runge-Kutta 4 de tamanho h no parametro afim */
export function rk4Step(s, h) {
  const { a, E, L } = s;
  const k1 = derivs(s.r, s.theta, s.pr, s.pth, E, L, a, _k[0]);
  const k2 = derivs(
    s.r + 0.5 * h * k1.dr, s.theta + 0.5 * h * k1.dth,
    s.pr + 0.5 * h * k1.dpr, s.pth + 0.5 * h * k1.dpth, E, L, a, _k[1]);
  const k3 = derivs(
    s.r + 0.5 * h * k2.dr, s.theta + 0.5 * h * k2.dth,
    s.pr + 0.5 * h * k2.dpr, s.pth + 0.5 * h * k2.dpth, E, L, a, _k[2]);
  const k4 = derivs(
    s.r + h * k3.dr, s.theta + h * k3.dth,
    s.pr + h * k3.dpr, s.pth + h * k3.dpth, E, L, a, _k[3]);

  const c = h / 6;
  s.r     += c * (k1.dr   + 2 * k2.dr   + 2 * k3.dr   + k4.dr);
  s.theta += c * (k1.dth  + 2 * k2.dth  + 2 * k3.dth  + k4.dth);
  s.phi   += c * (k1.dphi + 2 * k2.dphi + 2 * k3.dphi + k4.dphi);
  s.t     += c * (k1.dt   + 2 * k2.dt   + 2 * k3.dt   + k4.dt);
  s.pr    += c * (k1.dpr  + 2 * k2.dpr  + 2 * k3.dpr  + k4.dpr);
  s.pth   += c * (k1.dpth + 2 * k2.dpth + 2 * k3.dpth + k4.dpth);
  s.lambda += h;

  // reflexao no eixo de simetria (theta sai de [0, pi])
  if (s.theta < 0) { s.theta = -s.theta; s.phi += Math.PI; s.pth = -s.pth; }
  else if (s.theta > Math.PI) { s.theta = 2 * Math.PI - s.theta; s.phi += Math.PI; s.pth = -s.pth; }
  return s;
}

/**
 * Passo adaptativo (magnitude; o sinal vem do sentido do tracado).
 *
 * Dois criterios simultaneos:
 *   (a) fracao da distancia ao horizonte  -> h < 0.09 (r - r_+)
 *       impede saltar por cima do horizonte;
 *   (b) angulo de deflexao por passo      -> h < 0.010 r^2
 *       vem de dalpha/dlambda ~ 2M/r^2: mantem a curvatura acumulada por
 *       passo abaixo de ~0.02 rad, que e o que garante a precisao da lente.
 *
 * Longe domina (a) (h ~ 0.09 r, avanco geometrico rapido);
 * perto domina (b) (h ~ 0.01 r^2, passos finos onde a luz curva de verdade).
 */
export function adaptiveStep(s, scale = 1) {
  const rp = horizonOuter(s.a);
  const dh = Math.max(1e-4, s.r - rp);
  let h = Math.min(0.09 * dh, 0.010 * s.r * s.r) * scale;

  // (c) limitador do eixo polar: |dtheta| <= 0.15 sin(theta) por passo.
  // Um foton/particula com |L| pequeno mas nao nulo tem ponto de retorno em
  // sin(theta_min) ~ |L|/sqrt(Q), arbitrariamente perto do eixo, onde
  // dp_theta/dlambda ~ L^2/sin^3(theta) explode. Aproximar-se apenas de forma
  // geometrica resolve o retorno em qualquer escala.
  const st = Math.sin(s.theta);
  const Sigma = s.r * s.r + s.a * s.a * Math.cos(s.theta) ** 2;
  const dTheta = Math.abs(s.pth) / Math.max(Sigma, 1e-9);
  h = Math.min(h, (0.15 * Math.max(st, 1e-3)) / Math.max(dTheta, 1e-12));

  return Math.max(1e-7, Math.min(h, 4 * s.r));
}

/**
 * Integra uma geodesica ate escapar, ser capturada ou esgotar os passos.
 * Retorna a lista de pontos pseudo-cartesianos (para desenhar trajetorias).
 */
export function traceGeodesic(s0, opts = {}) {
  const {
    maxSteps = 4000,
    rEscape = 4000,
    stepScale = 1,
    record = true,
    recordEvery = 1,
  } = opts;

  const s = { ...s0 };
  const path = [];
  const rp = horizonOuter(s.a) * 1.0005;
  const sign = s.backward ? -1 : 1;      // ver nota em initState
  let status = 'maxsteps';

  for (let i = 0; i < maxSteps; i++) {
    if (record && i % recordEvery === 0) {
      const c = blToCartesian(s.r, s.theta, s.phi, s.a);
      path.push(c.x, c.y, c.z);
    }
    if (s.r <= rp) { status = 'captured'; break; }
    if (s.r >= rEscape) { status = 'escaped'; break; }
    if (!Number.isFinite(s.r) || !Number.isFinite(s.pr)) { status = 'diverged'; break; }
    rk4Step(s, sign * adaptiveStep(s, stepScale));
  }
  return { state: s, path, status };
}

/**
 * Fator de redshift g = nu_obs / nu_emit para emissao por materia em orbita
 * circular equatorial (velocidade angular Omega), observada por um ZAMO.
 *
 *   g = 1 / [ u^t (E - Omega L) ],  u^t = 1/sqrt(-(g_tt + 2 Omega g_tp + Omega^2 g_pp))
 *
 * Inclui simultaneamente: redshift gravitacional, Doppler orbital e
 * arraste de referencial. STATUS: EXATO em Kerr.
 */
export function redshiftFactor(r, a, Omega, E, L) {
  const g = metric(r, Math.PI / 2, a);
  const den = -(g.tt + 2 * Omega * g.tp + Omega * Omega * g.pp);
  if (den <= 0) return 0;
  const ut = 1 / Math.sqrt(den);
  const d = ut * (E - Omega * L);
  return d > 0 ? 1 / d : 0;
}

/**
 * Deflexao de luz no campo fraco: alpha = 4GM/(c^2 b) = 4/b em r_g.
 * STATUS: APROXIMACAO de primeira ordem, valida para b >> r_g
 * (erro < 0.2% para b > 100 r_g). Usada apenas para raios que nunca
 * entram na esfera de integracao numerica.
 */
export const weakDeflection = (b) => 4 / Math.max(b, 1e-6);

export { horizonOuter, auxiliary };
