/**
 * Metrica de Kerr em coordenadas de Boyer-Lindquist.
 *
 * UNIDADES GEOMETRIZADAS: G = c = M = 1.
 *   - comprimentos em r_g = GM/c^2
 *   - tempos     em r_g/c
 *   - o parametro de spin `a` e adimensional (a = a* = Jc/GM^2), 0 <= a < 1
 *
 * Assinatura (-,+,+,+). Coordenadas (t, r, theta, phi).
 *
 * STATUS: SOLUCAO EXATA das equacoes de Einstein no vacuo (Kerr 1963).
 * Nada aqui e aproximacao — as aproximacoes aparecem so no integrador numerico
 * (erro de truncamento controlado) e nos modelos de materia.
 */

/** Grandezas auxiliares reaproveitadas por quase tudo */
export function auxiliary(r, theta, a) {
  const ct = Math.cos(theta), st = Math.sin(theta);
  const s2 = st * st, c2 = ct * ct;
  const a2 = a * a, r2 = r * r;
  const Sigma = r2 + a2 * c2;
  const Delta = r2 - 2 * r + a2;
  const P = r2 + a2;
  const A = P * P - a2 * Delta * s2;
  return { ct, st, s2, c2, a2, r2, Sigma, Delta, P, A };
}

/** Componentes covariantes g_{mu nu} (as nulas sao omitidas) */
export function metric(r, theta, a) {
  const { s2, Sigma, Delta, A } = auxiliary(r, theta, a);
  return {
    tt: -(1 - (2 * r) / Sigma),
    tp: (-2 * a * r * s2) / Sigma,
    rr: Sigma / Delta,
    hh: Sigma,
    pp: (A / Sigma) * s2,
  };
}

/** Componentes contravariantes g^{mu nu} */
export function inverseMetric(r, theta, a) {
  const { s2, a2, Sigma, Delta, A } = auxiliary(r, theta, a);
  const s2s = Math.max(s2, 1e-12);          // guarda no eixo de simetria
  const SD = Sigma * Delta;
  return {
    tt: -A / SD,
    tp: (-2 * a * r) / SD,
    pp: (Delta - a2 * s2s) / (SD * s2s),
    rr: Delta / Sigma,
    hh: 1 / Sigma,
  };
}

/**
 * Derivadas analiticas de g^{mu nu} em r e theta.
 * A metrica e estacionaria e axissimetrica: d/dt = d/dphi = 0, portanto
 * p_t e p_phi sao constantes de movimento (energia e momento angular).
 * Usar derivadas analiticas em vez de diferencas finitas evita perda
 * catastrofica de precisao perto do horizonte.
 */
export function inverseMetricDerivatives(r, theta, a) {
  const { ct, st, s2, a2, Sigma, Delta, P, A } = auxiliary(r, theta, a);
  const s2s = Math.max(s2, 1e-12);
  const sc = st * ct;

  const dS_dr = 2 * r;
  const dS_dh = -2 * a2 * sc;
  const dD_dr = 2 * r - 2;
  const dA_dr = 4 * r * P - a2 * s2 * dD_dr;
  const dA_dh = -2 * a2 * Delta * sc;

  const SD = Sigma * Delta;
  const SD2 = SD * SD;
  const dSD_dr = dS_dr * Delta + Sigma * dD_dr;
  const dSD_dh = dS_dh * Delta;

  // g^tt = -A/(Sigma Delta)
  const dtt_dr = -(dA_dr * SD - A * dSD_dr) / SD2;
  const dtt_dh = -(dA_dh * SD - A * dSD_dh) / SD2;

  // g^tp = -2 a r/(Sigma Delta)
  const dtp_dr = -2 * a * (SD - r * dSD_dr) / SD2;
  const dtp_dh = 2 * a * r * dSD_dh / SD2;

  // g^pp = (Delta - a^2 sin^2) / (Sigma Delta sin^2)
  const N = Delta - a2 * s2s;
  const Den = SD * s2s;
  const Den2 = Den * Den;
  const dN_dr = dD_dr;
  const dN_dh = -2 * a2 * sc;
  const dDen_dr = dSD_dr * s2s;
  const dDen_dh = dSD_dh * s2s + SD * 2 * sc;
  const dpp_dr = (dN_dr * Den - N * dDen_dr) / Den2;
  const dpp_dh = (dN_dh * Den - N * dDen_dh) / Den2;

  // g^rr = Delta/Sigma
  const S2 = Sigma * Sigma;
  const drr_dr = (dD_dr * Sigma - Delta * dS_dr) / S2;
  const drr_dh = (-Delta * dS_dh) / S2;

  // g^hh = 1/Sigma
  const dhh_dr = -dS_dr / S2;
  const dhh_dh = -dS_dh / S2;

  return {
    r:  { tt: dtt_dr, tp: dtp_dr, pp: dpp_dr, rr: drr_dr, hh: dhh_dr },
    th: { tt: dtt_dh, tp: dtp_dh, pp: dpp_dh, rr: drr_dh, hh: dhh_dh },
  };
}

/* ------------------------------------------------------------------ */
/*  Geometria do horizonte e orbitas notaveis (formulas fechadas)       */
/* ------------------------------------------------------------------ */

/** Horizonte externo r_+ = 1 + sqrt(1 - a^2) */
export const horizonOuter = (a) => 1 + Math.sqrt(Math.max(0, 1 - a * a));
/** Horizonte de Cauchy (interno) r_- */
export const horizonInner = (a) => 1 - Math.sqrt(Math.max(0, 1 - a * a));
/** Ergosfera: r_E(theta) = 1 + sqrt(1 - a^2 cos^2 theta) */
export const ergosphere = (a, theta) =>
  1 + Math.sqrt(Math.max(0, 1 - a * a * Math.cos(theta) ** 2));

/**
 * Orbita circular de fotons no plano equatorial (Bardeen, Press & Teukolsky 1972)
 * r_ph = 2 { 1 + cos[ (2/3) arccos(-/+ a) ] };  sinal superior = progrado.
 */
export function photonSphere(a, prograde = true) {
  const s = prograde ? -a : a;
  return 2 * (1 + Math.cos((2 / 3) * Math.acos(Math.max(-1, Math.min(1, s)))));
}

/** Esfera de fotons polar (orbita esferica que cruza o eixo) — raiz numerica */
export function photonSpherePolar(a) {
  // Orbita esferica com xi = 0 => M(r^2 - a^2) - r*Delta = 0
  let lo = 1.0, hi = 4.0;
  const f = (r) => (r * r - a * a) - r * (r * r - 2 * r + a * a);
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(lo) * f(mid) <= 0) hi = mid; else lo = mid;
  }
  return 0.5 * (lo + hi);
}

/** ISCO (Bardeen, Press & Teukolsky 1972) */
export function isco(a, prograde = true) {
  const a2 = a * a;
  const Z1 = 1 + Math.cbrt(1 - a2) * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const Z2 = Math.sqrt(3 * a2 + Z1 * Z1);
  const root = Math.sqrt(Math.max(0, (3 - Z1) * (3 + Z1 + 2 * Z2)));
  return 3 + Z2 + (prograde ? -root : root);
}

/**
 * Parametro de impacto critico equatorial: a borda da sombra vista de lado.
 * Fotons com b menor que este sao capturados.
 *
 *   xi(r_ph) = [ (r^2 - a^2) - r*Delta ] / [ a (r - 1) ]     (M = 1)
 *
 * Reduz a 3*sqrt(3) = 5.196 quando a -> 0. O valor progrado e MENOR que o
 * retrogrado: o arraste de referencial ajuda o foton co-rotante a escapar,
 * e e isso que achata a sombra de um lado so.
 */
export function criticalImpactParameter(a, prograde = true) {
  if (a < 1e-6) return 3 * Math.sqrt(3);
  const r = photonSphere(a, prograde);
  const D = r * r - 2 * r + a * a;
  return Math.abs(((r * r - a * a) - r * D) / (a * (r - 1)));
}

/** Orbita circular marginalmente ligada (r_mb): limite de captura para queda parabolica */
export const marginallyBound = (a, prograde = true) =>
  prograde ? 2 - a + 2 * Math.sqrt(1 - a) : 2 + a + 2 * Math.sqrt(1 + a);

/** Velocidade angular de arraste do horizonte, Omega_H = a/(r_+^2 + a^2) */
export function horizonAngularVelocity(a) {
  const rp = horizonOuter(a);
  return a / (rp * rp + a * a);
}

/** Area do horizonte A_H = 4 pi (r_+^2 + a^2) */
export function horizonArea(a) {
  const rp = horizonOuter(a);
  return 4 * Math.PI * (rp * rp + a * a);
}

/** Massa irredutivel / M = sqrt((1 + sqrt(1-a^2))/2) */
export const irreducibleMassFraction = (a) =>
  Math.sqrt((1 + Math.sqrt(Math.max(0, 1 - a * a))) / 2);

/** Fracao de energia rotacional extraivel (processo de Penrose ideal) */
export const rotationalEnergyFraction = (a) => 1 - irreducibleMassFraction(a);

/**
 * Velocidade angular kepleriana de uma orbita circular equatorial:
 * Omega = +/- 1 / (r^{3/2} +/- a)   [rad por unidade de tempo geometrico]
 */
export const keplerOmega = (r, a, prograde = true) =>
  (prograde ? 1 : -1) / (Math.pow(r, 1.5) + (prograde ? a : -a));

/**
 * Eficiencia radiativa de um disco fino que termina na ISCO:
 * eta = 1 - E_isco, com E a energia especifica da orbita circular.
 */
export function circularEnergy(r, a, prograde = true) {
  const s = prograde ? 1 : -1;
  const sr = Math.sqrt(r);
  const num = r * r - 2 * r + s * a * sr;
  const den = r * Math.sqrt(r * r - 3 * r + 2 * s * a * sr);
  return num / den;
}

/** Momento angular especifico de uma orbita circular equatorial */
export function circularAngularMomentum(r, a, prograde = true) {
  const s = prograde ? 1 : -1;
  const sr = Math.sqrt(r);
  const num = s * sr * (r * r - 2 * s * a * sr + a * a);
  const den = r * Math.sqrt(r * r - 3 * r + 2 * s * a * sr);
  return num / den;
}

/** Eficiencia de conversao massa-energia do disco (Novikov-Thorne) */
export function diskEfficiency(a, prograde = true) {
  const r = isco(a, prograde);
  return 1 - circularEnergy(r, a, prograde);
}

/* ------------------------------------------------------------------ */
/*  Observadores locais                                                */
/* ------------------------------------------------------------------ */

/**
 * Lapso do observador ZAMO (locally non-rotating frame, Bardeen 1970):
 * alpha = sqrt(Sigma Delta / A) = dtau/dt do ZAMO.
 * O ZAMO existe ate o horizonte (o observador estatico deixa de existir
 * na ergosfera), por isso ele e o referencial-base do ray tracer.
 */
export function zamo(r, theta, a) {
  const { Sigma, Delta, A, s2 } = auxiliary(r, theta, a);
  const alpha = Math.sqrt(Math.max(1e-12, (Sigma * Delta) / A));
  const omega = (2 * a * r) / A;                 // arraste de referencial
  return {
    alpha,
    omega,
    // triade espacial ortonormal em termos da base coordenada
    er: Math.sqrt(Math.max(0, Delta / Sigma)),    // e_rhat = er * d/dr
    eh: 1 / Math.sqrt(Sigma),                     // e_thetahat = eh * d/dtheta
    ep: Math.sqrt(Sigma / A) / Math.sqrt(Math.max(1e-12, s2)), // e_phihat = ep * d/dphi
  };
}

/** dtau/dt de um observador estatico (so existe fora da ergosfera) */
export function staticTimeDilation(r, theta, a) {
  const { Sigma } = auxiliary(r, theta, a);
  const v = 1 - (2 * r) / Sigma;
  return v > 0 ? Math.sqrt(v) : NaN;
}

/** dtau/dt de um orbitador circular equatorial com velocidade angular Omega */
export function orbitTimeDilation(r, a, Omega) {
  const g = metric(r, Math.PI / 2, a);
  const v = -(g.tt + 2 * Omega * g.tp + Omega * Omega * g.pp);
  return v > 0 ? Math.sqrt(v) : NaN;
}

/**
 * Velocidade linear de um orbitador circular medida por um ZAMO co-localizado.
 * v = (Omega - omega) * sqrt(g_phiphi) / alpha   (em unidades de c)
 */
export function orbitVelocityZAMO(r, a, Omega) {
  const z = zamo(r, Math.PI / 2, a);
  const g = metric(r, Math.PI / 2, a);
  return ((Omega - z.omega) * Math.sqrt(g.pp)) / z.alpha;
}

/**
 * Contorno da sombra do buraco negro visto do infinito com inclinacao `inc`
 * (Chandrasekhar / Bardeen). Retorna pontos (alpha, beta) no plano do ceu,
 * em unidades de r_g. Para a=0 reduz ao circulo de raio 3*sqrt(3) = 5.196.
 */
export function shadowOutline(a, inc, samples = 256) {
  const pts = [];
  if (a < 1e-3) {
    // Limite de Schwarzschild: circulo de raio b = 3*sqrt(3) r_g.
    // (a formula de Chandrasekhar tem 0/0 em a -> 0; a diferenca visual
    //  entre a=0 e a=1e-3 e menor que um pixel)
    const R = 3 * Math.sqrt(3);
    for (let i = 0; i < samples; i++) {
      const t = (i / samples) * 2 * Math.PI;
      pts.push([R * Math.cos(t), R * Math.sin(t)]);
    }
    return pts;
  }
  const rmin = photonSphere(a, true);
  const rmax = photonSphere(a, false);
  const si = Math.sin(inc), ci = Math.cos(inc);
  const upper = [], lower = [];
  const n = Math.max(32, samples >> 1);
  for (let i = 0; i <= n; i++) {
    const r = rmin + ((rmax - rmin) * i) / n;
    const D = r * r - 2 * r + a * a;
    const xi = ((r * r - a * a) - r * D) / (a * (r - 1));
    const eta = (r * r * r * (4 * D - r * (r - 1) * (r - 1))) / (a * a * (r - 1) * (r - 1));
    const alpha = -xi / Math.max(1e-6, si);
    const b2 = eta + a * a * ci * ci - (xi * xi * ci * ci) / Math.max(1e-6, si * si);
    if (b2 < 0) continue;
    const beta = Math.sqrt(b2);
    upper.push([alpha, beta]);
    lower.push([alpha, -beta]);
  }
  lower.reverse();
  return upper.concat(lower);
}

/** Raios medio/minimo/maximo da sombra, em r_g */
export function shadowRadii(a, inc) {
  const pts = shadowOutline(a, inc, 512);
  if (!pts.length) return { mean: 3 * Math.sqrt(3), min: 3 * Math.sqrt(3), max: 3 * Math.sqrt(3) };
  let cx = 0;
  for (const p of pts) cx += p[0];
  cx /= pts.length;
  let sum = 0, min = Infinity, max = 0;
  for (const p of pts) {
    const d = Math.hypot(p[0] - cx, p[1]);
    sum += d; min = Math.min(min, d); max = Math.max(max, d);
  }
  return { mean: sum / pts.length, min, max, centroidX: cx };
}
