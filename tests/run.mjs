/**
 * Suite de verificacao fisica.
 *
 * Cada teste compara o codigo com um resultado ANALITICO conhecido da
 * literatura (Bardeen-Press-Teukolsky 1972, Chandrasekhar 1983, Schwarzschild,
 * relatividade restrita). Se um destes falhar, a fisica do simulador esta errada.
 *
 *   node tests/run.mjs
 */

import * as K from '../src/physics/KerrMetric.js';
import {
  initState, rk4Step, traceGeodesic, carterConstant, hamiltonian,
  cartesianToBL, blToCartesian, zamoBasisCartesian, stateToLocalVelocity,
  redshiftFactor, adaptiveStep,
} from '../src/physics/KerrGeodesic.js';
import { BlackHole } from '../src/physics/BlackHole.js';
import { RelativitySystem, blackbodyRGB, bvToTemperature } from '../src/physics/RelativitySystem.js';
import { OrbitalElements, circularOrbitVelocity } from '../src/physics/OrbitalMechanics.js';
import { relativisticPrecession } from '../src/universe/UniverseManager.js';
import { GravitySystem } from '../src/physics/GravitySystem.js';
import { Vec3, Quat } from '../src/core/MathUtils.js';
import { C } from '../src/core/Constants.js';
import { equatorialToGalacticMatrix, radecToGalactic } from '../src/universe/StarCatalog.js';
import { SettingsManager } from '../src/core/SettingsManager.js';
import { TimeManager } from '../src/core/TimeManager.js';
import { planCapture } from '../src/render/CaptureSystem.js';
import {
  cartesianCoordinateVelocityToZamo, zamoVelocityToCartesianCoordinate,
  zamoVelocityToCoordinate, blVelocityToCartesian, zamoFrame,
} from '../src/physics/ObserverFrame.js';
import {
  novikovThorneCorrection, novikovThorneProfile, diskBandCompatibility,
} from '../src/physics/AccretionModels.js';
import {
  tidalDisruptionEstimate, fallbackRate, binaryInspiral, kerrRingdown220,
  NumericalRelativityCatalog,
} from '../src/physics/TransientModels.js';

let pass = 0, fail = 0;
const results = [];

function ok(name, cond, detail = '') {
  if (cond) { pass++; results.push(['✓', name, detail]); }
  else { fail++; results.push(['✗', name, detail]); }
}
function near(name, got, want, tol, unit = '') {
  const err = Math.abs(got - want);
  const rel = want !== 0 ? err / Math.abs(want) : err;
  ok(name, err <= tol || rel <= tol,
    `obtido ${fmt(got)}${unit}  esperado ${fmt(want)}${unit}  (erro rel ${rel.toExponential(2)})`);
}
const fmt = (x) => (Number.isFinite(x) ? (Math.abs(x) > 1e5 || (Math.abs(x) < 1e-3 && x !== 0)
  ? x.toExponential(6) : x.toPrecision(8)) : String(x));

function section(t) { results.push(['—', `\x1b[36m${t}\x1b[0m`, '']); }

/* ================================================================== */
section('Geometria de Kerr — solucoes fechadas (BPT 1972)');

near('horizonte r+ (a=0) = 2', K.horizonOuter(0), 2, 1e-12);
near('horizonte r+ (a=1) = 1', K.horizonOuter(1), 1, 1e-12);
near('horizonte r+ (a=0.9)', K.horizonOuter(0.9), 1 + Math.sqrt(1 - 0.81), 1e-12);

near('esfera de fotons (a=0) = 3', K.photonSphere(0, true), 3, 1e-9);
near('esfera de fotons progrado (a=1) = 1', K.photonSphere(1, true), 1, 1e-9);
near('esfera de fotons retrogrado (a=1) = 4', K.photonSphere(1, false), 4, 1e-9);

near('ISCO (a=0) = 6', K.isco(0, true), 6, 1e-9);
near('ISCO progrado (a=1) = 1', K.isco(1, true), 1, 1e-7);
near('ISCO retrogrado (a=1) = 9', K.isco(1, false), 9, 1e-7);
near('ISCO progrado (a=0.9)', K.isco(0.9, true), 2.320883, 1e-5);

near('orbita marginalmente ligada (a=0) = 4', K.marginallyBound(0, true), 4, 1e-12);
near('ergosfera equatorial (a=0.9) = 2', K.ergosphere(0.9, Math.PI / 2), 2, 1e-12);
near('ergosfera polar (a=0.9) = r+', K.ergosphere(0.9, 0), K.horizonOuter(0.9), 1e-12);

near('eficiencia do disco (a=0) = 1 - sqrt(8/9)',
  K.diskEfficiency(0, true), 1 - Math.sqrt(8 / 9), 1e-9);
ok('eficiencia do disco (a=0.998) entre 30% e 33%',
  K.diskEfficiency(0.998, true) > 0.30 && K.diskEfficiency(0.998, true) < 0.33,
  `${(K.diskEfficiency(0.998, true) * 100).toFixed(2)} %`);

near('raio da sombra (a=0) = 3*sqrt(3)', K.shadowRadii(0, Math.PI / 2).mean, 3 * Math.sqrt(3), 1e-6);
ok('sombra de Kerr e assimetrica (a=0.99, i=90°)',
  Math.abs(K.shadowRadii(0.99, Math.PI / 2).centroidX) > 0.5,
  `deslocamento do centroide = ${K.shadowRadii(0.99, Math.PI / 2).centroidX.toFixed(3)} r_g`);

near('massa irredutivel (a=0) = M', K.irreducibleMassFraction(0), 1, 1e-12);
near('energia rotacional extraivel (a=1) = 1 - 1/sqrt(2)',
  K.rotationalEnergyFraction(1), 1 - 1 / Math.SQRT2, 1e-12);

/* ================================================================== */
section('Metrica: consistencia g^{mu nu} g_{nu rho} = delta');

for (const [r, th, a] of [[8, 1.1, 0.7], [3.5, 0.4, 0.95], [50, Math.PI / 2, 0.3]]) {
  const g = K.metric(r, th, a);
  const ig = K.inverseMetric(r, th, a);
  // bloco (t, phi)
  const d11 = ig.tt * g.tt + ig.tp * g.tp;
  const d12 = ig.tt * g.tp + ig.tp * g.pp;
  const d22 = ig.tp * g.tp + ig.pp * g.pp;
  near(`g^tt g_tt + g^tp g_pt = 1  (r=${r}, a=${a})`, d11, 1, 1e-10);
  near(`termo cruzado = 0  (r=${r}, a=${a})`, d12, 0, 1e-10);
  near(`g^tp g_pt + g^pp g_pp = 1  (r=${r}, a=${a})`, d22, 1, 1e-10);
  near(`g^rr g_rr = 1  (r=${r}, a=${a})`, ig.rr * g.rr, 1, 1e-12);
  near(`g^hh g_hh = 1  (r=${r}, a=${a})`, ig.hh * g.hh, 1, 1e-12);
}

/* derivadas analiticas contra diferencas finitas */
{
  const a = 0.83, r = 6.4, th = 0.9, h = 1e-5;
  const d = K.inverseMetricDerivatives(r, th, a);
  const fdr = (k) => (K.inverseMetric(r + h, th, a)[k] - K.inverseMetric(r - h, th, a)[k]) / (2 * h);
  const fdt = (k) => (K.inverseMetric(r, th + h, a)[k] - K.inverseMetric(r, th - h, a)[k]) / (2 * h);
  for (const k of ['tt', 'tp', 'pp', 'rr', 'hh']) {
    near(`d(g^${k})/dr analitica = numerica`, d.r[k], fdr(k), 1e-6);
    near(`d(g^${k})/dtheta analitica = numerica`, d.th[k], fdt(k), 1e-6);
  }
}

/* ================================================================== */
section('Geodesicas nulas: constantes de movimento');

{
  const a = 0.87;
  const s = initState(20, 1.0, 0.3, a, dirLocal(20, 1.0, 0.3, a, new Vec3(-0.9, 0.2, 0.35)), false, true);
  const Q0 = carterConstant(s), H0 = hamiltonian(s);
  const E0 = s.E, L0 = s.L;
  for (let i = 0; i < 4000; i++) {
    if (s.r <= K.horizonOuter(a) * 1.001 || s.r > 400) break;
    rk4Step(s, -adaptiveStep(s, 0.5));
  }
  const Q1 = carterConstant(s), H1 = hamiltonian(s);
  ok('E conservado exatamente (p_t nao entra nas equacoes)', s.E === E0);
  ok('L conservado exatamente (p_phi nao entra nas equacoes)', s.L === L0);
  near('hamiltoniano H = 0 preservado', H1, H0, 1e-6);
  ok('|H| permanece proximo de zero', Math.abs(H1) < 1e-5, `H = ${H1.toExponential(3)}`);
  const relQ = Math.abs(Q1 - Q0) / Math.max(Math.abs(Q0), 1e-12);
  ok('constante de Carter conservada (erro < 1e-5)', relQ < 1e-5,
    `erro relativo = ${relQ.toExponential(3)}`);
}

/* ================================================================== */
section('Deflexao da luz: limite de campo fraco alpha = 4M/b');

for (const b of [200, 500, 1500]) {
  const a = 0;
  const r0 = 20000;
  const p = new Vec3(-r0, b, 0);
  const dir = new Vec3(1, 0, 0);
  const { r, theta, phi } = cartesianToBL(p.x, p.y, p.z, a);
  const s = initState(r, theta, phi, a, dirLocal(r, theta, phi, a, dir), false, true);
  const out = traceGeodesic(s, { maxSteps: 20000, rEscape: r0 * 1.6, stepScale: 1.0, record: true, recordEvery: 1 });
  const n = out.path.length / 3;
  const p1 = new Vec3(out.path[(n - 2) * 3], out.path[(n - 2) * 3 + 1], out.path[(n - 2) * 3 + 2]);
  const p2 = new Vec3(out.path[(n - 1) * 3], out.path[(n - 1) * 3 + 1], out.path[(n - 1) * 3 + 2]);
  const dOut = Vec3.sub(p2, p1).normalize();
  const defl = Math.acos(Math.max(-1, Math.min(1, dOut.dot(dir))));
  near(`deflexao para b=${b} r_g`, defl, 4 / b, 0.02, ' rad');
}

/* ================================================================== */
section('Captura de fotons: b critico = 3*sqrt(3) para a=0');

{
  const a = 0, bc = 3 * Math.sqrt(3), r0 = 3000;
  const shoot = (b) => {
    const p = new Vec3(-r0, b, 0);
    const { r, theta, phi } = cartesianToBL(p.x, p.y, p.z, a);
    const s = initState(r, theta, phi, a, dirLocal(r, theta, phi, a, new Vec3(1, 0, 0)), false, true);
    return traceGeodesic(s, { maxSteps: 60000, rEscape: r0 * 1.5, stepScale: 0.6, record: false }).status;
  };
  ok('b = 0.95 b_c  -> capturado', shoot(bc * 0.95) === 'captured', `b=${(bc * 0.95).toFixed(3)}`);
  ok('b = 1.05 b_c  -> escapa', shoot(bc * 1.05) === 'escaped', `b=${(bc * 1.05).toFixed(3)}`);
  ok('b = 0.99 b_c  -> capturado', shoot(bc * 0.99) === 'captured');
  ok('b = 1.01 b_c  -> escapa', shoot(bc * 1.01) === 'escaped');
}

/* ================================================================== */
section('Frame dragging: b critico difere entre progrado e retrogrado');

{
  const a = 0.95, r0 = 3000;
  const shoot = (b) => {
    const p = new Vec3(-r0, b, 0);
    const { r, theta, phi } = cartesianToBL(p.x, p.y, p.z, a);
    const s = initState(r, theta, phi, a, dirLocal(r, theta, phi, a, new Vec3(1, 0, 0)), false, true);
    return traceGeodesic(s, { maxSteps: 60000, rEscape: r0 * 1.5, stepScale: 0.6, record: false }).status;
  };
  const bcrit = (sign) => {
    let lo = 0.5, hi = 9;
    for (let i = 0; i < 40; i++) {
      const mid = 0.5 * (lo + hi);
      if (shoot(sign * mid) === 'captured') lo = mid; else hi = mid;
    }
    return 0.5 * (lo + hi);
  };
  // Observador em x = -r0 olhando para +x: o foton que CHEGA viaja no sentido
  // -x, entao um desvio em +y corresponde a L_z > 0, ou seja PROGRADO.
  const bp = bcrit(+1), bm = bcrit(-1);
  const anaPro = K.criticalImpactParameter(a, true);
  const anaRetro = K.criticalImpactParameter(a, false);

  ok('lateralidade correta: desvio +y = foton progrado = b critico MENOR',
    bp < bm, `b(+y) = ${bp.toFixed(3)},  b(-y) = ${bm.toFixed(3)}`);
  near('b critico progrado bate com xi(r_ph) analitico', bp, anaPro, 0.05);
  near('b critico retrogrado bate com xi(r_ph) analitico', bm, anaRetro, 0.01);
  near('limite de Schwarzschild de xi(r_ph) -> 3*sqrt(3)',
    K.criticalImpactParameter(1e-5, true), 3 * Math.sqrt(3), 1e-3);
  ok('assimetria da sombra e grande para a=0.95',
    Math.abs(anaRetro - anaPro) > 4, `${(anaRetro - anaPro).toFixed(3)} r_g de assimetria`);
}

/* ================================================================== */
section('Disco: fator de redshift g');

{
  const a = 0.7, r = 10;
  const Om = K.keplerOmega(r, a, true);
  // fotons emitidos com L>0 (lado que se afasta) e L<0 (lado que se aproxima)
  const E = 1;
  // p_phi = L com o MESMO sinal de Omega => emissor caminha junto com o foton
  // => lado que se APROXIMA do observador => blueshift.
  const gApproach = redshiftFactor(r, a, Om, E, +3.0);
  const gRecede = redshiftFactor(r, a, Om, E, -3.0);
  ok('lado que se aproxima tem g > lado que se afasta', gApproach > gRecede,
    `g_aprox = ${gApproach.toFixed(4)}  g_afasta = ${gRecede.toFixed(4)}`);
  ok('emissao radial (L=0) sofre redshift gravitacional', redshiftFactor(r, a, Om, 1, 0) < 1,
    `g = ${redshiftFactor(r, a, Om, 1, 0).toFixed(4)}`);
}

/* ================================================================== */
section('Observadores: dilatacao temporal');

{
  const bh = new BlackHole({ mass: 10 * C.Msun, spin: 0 });
  near('dtau/dt estatico em r = 2 r_s', bh.staticDilation(2 * bh.rs), Math.sqrt(1 - 0.5), 1e-12);
  near('dtau/dt estatico em r = 100 r_s', bh.staticDilation(100 * bh.rs), Math.sqrt(1 - 0.01), 1e-12);
  near('redshift z em r = 2 r_s', bh.gravitationalRedshift(2 * bh.rs), 1 / Math.sqrt(0.5) - 1, 1e-12);

  // orbitador circular em r = 6M (ISCO de Schwarzschild): dtau/dt = sqrt(1-3M/r)
  const rIsco = 6 * bh.rg;
  near('dtau/dt de orbitador na ISCO (a=0) = sqrt(1/2)',
    bh.orbitDilation(rIsco), Math.sqrt(1 - 3 / 6), 1e-9);
  // velocidade orbital na ISCO medida localmente = 0.5 c
  near('v orbital na ISCO (a=0) = 0.5 c', bh.orbitalVelocity(rIsco) / C.c, 0.5, 1e-6);
}

/* ================================================================== */
section('Velocidade angular de coordenada: Omega = 1/(r^{3/2} + a)');

{
  const bh = new BlackHole({ mass: 1e6 * C.Msun, spin: 0.5 });
  const r = 12 * bh.rg;
  const OmGeo = K.keplerOmega(12, 0.5, true);
  near('Omega SI corresponde a Omega geometrico',
    bh.keplerOmegaSI(r), (OmGeo * C.c) / bh.rg, 1e-9);
  // limite newtoniano longe: Omega -> sqrt(GM/r^3)
  const rFar = 1e6 * bh.rg;
  near('limite kepleriano newtoniano em r = 1e6 r_g',
    bh.keplerOmegaSI(rFar), Math.sqrt((C.G * bh.mass) / rFar ** 3), 1e-5);
}

/* ================================================================== */
section('Geodesicas temporais: orbita circular e estavel');

{
  const a = 0.6, r = 12;
  const Om = K.keplerOmega(r, a, true);
  const vz = K.orbitVelocityZAMO(r, a, Om);
  const s = initState(r, Math.PI / 2, 0, a, [0, 0, vz], true);
  let rmin = r, rmax = r;
  for (let i = 0; i < 6000; i++) {
    rk4Step(s, 0.35);
    rmin = Math.min(rmin, s.r); rmax = Math.max(rmax, s.r);
  }
  ok('orbita circular permanece circular (variacao de r < 0.1%)',
    (rmax - rmin) / r < 1e-3, `Δr/r = ${((rmax - rmin) / r).toExponential(2)}`);
  const loc = stateToLocalVelocity(s);
  near('velocidade local preservada', Math.hypot(...loc.v), Math.abs(vz), 1e-4);
  ok('dtau/dt do orbitador coincide com a formula fechada',
    Math.abs(loc.dtaudt - K.orbitTimeDilation(r, a, Om)) < 1e-4,
    `${loc.dtaudt.toFixed(8)} vs ${K.orbitTimeDilation(r, a, Om).toFixed(8)}`);
}

/* ================================================================== */
section('Relatividade restrita');

{
  const rel = new RelativitySystem();
  // aberracao: olhando para frente continua para frente
  const b = new Vec3(0, 0, 0.9);
  const fwd = rel.aberrate(new Vec3(0, 0, 1), b);
  near('aberracao preserva a direcao frontal', fwd.z, 1, 1e-9);
  const side = rel.aberrate(new Vec3(1, 0, 0), b);
  ok('linha de visada lateral e puxada para tras (ceu comprime para frente)',
    side.z < 0, `n_z = ${side.z.toFixed(4)}`);
  near('aberracao preserva norma', side.length(), 1, 1e-9);
  // cos(psi_s) = (0 - 0.9)/(1 - 0) = -0.9
  near('formula de aberracao', side.z, -0.9, 1e-9);

  near('Doppler para frente = sqrt((1+b)/(1-b))',
    rel.dopplerFactor(new Vec3(0, 0, 1), b), Math.sqrt(1.9 / 0.1), 1e-9);
  near('Doppler para tras = sqrt((1-b)/(1+b))',
    rel.dopplerFactor(new Vec3(0, 0, -1), b), Math.sqrt(0.1 / 1.9), 1e-9);

  // soma de velocidades nunca ultrapassa c
  const u = new Vec3(0.9 * C.c, 0, 0);
  const v = new Vec3(0.9 * C.c, 0, 0);
  const w = RelativitySystem.addVelocity(u, v);
  near('soma relativistica 0.9c + 0.9c = 0.99448c', w.length() / C.c, 1.8 / 1.81, 1e-9);
  ok('soma relativistica nunca passa de c', w.length() < C.c);

  // aceleracao propria constante por muito tempo: v -> c mas nunca alcanca
  let vel = new Vec3(0, 0, 0);
  const aP = new Vec3(0, 0, 100);
  for (let i = 0; i < 200000; i++) {
    vel.add(RelativitySystem.properAccelToCoordAccel(vel, aP).mul(1000));
  }
  ok('empuxo constante por 2e8 s nao ultrapassa c',
    vel.length() < C.c, `beta = ${(vel.length() / C.c).toFixed(9)}`);
  ok('mas chega perto de c', vel.length() / C.c > 0.99);

  const trav = RelativitySystem.relativisticTravel(C.g0, C.yr * 10);
  ok('viagem a 1 g por 10 anos: tempo proprio < tempo coordenado',
    trav.properTime < C.yr * 10, `tau = ${(trav.properTime / C.yr).toFixed(3)} a`);
}

/* ================================================================== */
section('Mecanica orbital');

{
  const mu = C.G * C.Msun;
  const el = new OrbitalElements({ a: C.AU, e: 0.0167, i: 0.1, Omega: 0.5, omega: 1.2, M0: 0.3, mu });
  near('periodo orbital a 1 UA = 1 ano', el.period / C.yr, 1.0, 2e-3);

  const st = el.stateAt(el.period * 0.37);
  const el2 = OrbitalElements.fromState(st.position, st.velocity, mu);
  near('ida e volta de elementos: a', el2.a, el.a, 1e-6);
  near('ida e volta de elementos: e', el2.e, el.e, 1e-5);
  near('ida e volta de elementos: i', el2.i, el.i, 1e-6);

  // precessao do perielio de Mercurio: 43 segundos de arco por seculo
  const merc = new OrbitalElements({
    a: 5.7909e10, e: 0.205630, i: 0, Omega: 0, omega: 0, M0: 0, mu,
  });
  const rate = relativisticPrecession(merc);              // rad/s
  const arcsecPerCentury = rate * (100 * C.yr) * (180 / Math.PI) * 3600;
  near('precessao relativistica de Mercurio', arcsecPerCentury, 43.0, 0.02, '″/seculo');

  // orbita circular newtoniana
  const v = circularOrbitVelocity(new Vec3(C.AU, 0, 0), C.Msun);
  near('velocidade orbital da Terra = 29.78 km/s', v.length(), 29784.7, 1e-3);
}

/* ================================================================== */
section('Gravidade e mares');

{
  const bh10 = new BlackHole({ mass: 10 * C.Msun, spin: 0 });
  const bh1e9 = new BlackHole({ mass: 1e9 * C.Msun, spin: 0 });
  ok('BN de 10 M☉ espaguetifica FORA do horizonte', bh10.spaghettifiesOutsideHorizon,
    `r_spag = ${(bh10.spaghettificationRadius / 1e3).toFixed(0)} km,  r+ = ${(bh10.horizonRadius / 1e3).toFixed(1)} km`);
  ok('BN de 1e9 M☉ NAO espaguetifica antes do horizonte', !bh1e9.spaghettifiesOutsideHorizon,
    `r_spag = ${(bh1e9.spaghettificationRadius / C.AU).toFixed(4)} UA,  r+ = ${(bh1e9.horizonRadius / C.AU).toFixed(2)} UA`);
  ok('mare no horizonte cai com M^2',
    Math.abs(Math.log10(bh10.tidalStretch(bh10.horizonRadius, 1)
      / bh1e9.tidalStretch(bh1e9.horizonRadius, 1)) - 16) < 0.05,
    `razao = 10^${Math.log10(bh10.tidalStretch(bh10.horizonRadius, 1) / bh1e9.tidalStretch(bh1e9.horizonRadius, 1)).toFixed(3)}`);

  // gravidade newtoniana: superficie da Terra
  const g = new GravitySystem();
  g.mode = 'newton';
  const acc = g.accelerationAt(new Vec3(C.Rearth, 0, 0), new Vec3(0, 0, 0),
    [{ position: new Vec3(0, 0, 0), mass: C.Mearth }]);
  near('gravidade na superficie da Terra = 9.80 m/s²', acc.length(), 9.7983, 1e-3);
}

/* ================================================================== */
section('Escalas e presets');

{
  const sgr = new BlackHole({ mass: 4.297e6 * C.Msun, spin: 0.9 });
  near('r_s de Sgr A* ≈ 0.0847 UA', sgr.rs / C.AU, 0.08483, 2e-3);
  const m87 = new BlackHole({ mass: 6.5e9 * C.Msun, spin: 0.9 });
  ok('horizonte de M87* maior que a orbita de Netuno (30 UA)',
    m87.horizonRadius / C.AU > 30, `${(m87.horizonRadius / C.AU).toFixed(1)} UA`);
  const bh10 = new BlackHole({ mass: 10 * C.Msun, spin: 0 });
  near('r_s de 10 M☉ ≈ 29.5 km', bh10.rs / 1e3, 29.53, 1e-3);
  ok('temperatura de Hawking de 10 M☉ ~ 6e-9 K',
    Math.abs(Math.log10(bh10.hawkingT) + 8.2) < 0.3, `${bh10.hawkingT.toExponential(3)} K`);

  // temperatura de pico do disco escala com M^{-1/4}
  const a1 = new BlackHole({ mass: 10 * C.Msun, spin: 0, eddingtonRatio: 0.1 });
  const a2 = new BlackHole({ mass: 1e8 * C.Msun, spin: 0, eddingtonRatio: 0.1 });
  const ratio = a1.diskPeakT / a2.diskPeakT;
  near('T_pico do disco escala com M^(-1/4)', ratio, Math.pow(1e7, 0.25), 0.02);
  ok('disco de 10 M☉ emite em raios X', a1.diskBand === 'raios X', a1.diskBand);
  ok('disco de 1e8 M☉ emite no UV/visivel',
    a2.diskBand === 'ultravioleta' || a2.diskBand === 'visivel', a2.diskBand);
}

/* ================================================================== */
section('Cor de corpo negro e catalogo');

{
  const sun = blackbodyRGB(5772);
  ok('Sol (5772 K) e aproximadamente branco',
    Math.max(...sun) - Math.min(...sun) < 0.30, `rgb = [${sun.map((x) => x.toFixed(3))}]`);
  const hot = blackbodyRGB(20000);
  ok('estrela O/B (20000 K) e azulada', hot[2] >= hot[0], `rgb = [${hot.map((x) => x.toFixed(3))}]`);
  const cool = blackbodyRGB(3000);
  ok('estrela M (3000 K) e avermelhada', cool[0] > cool[2], `rgb = [${cool.map((x) => x.toFixed(3))}]`);
  near('B-V = 0.65 (tipo G) -> ~5750 K', bvToTemperature(0.65), 5750, 0.05);

  const m = equatorialToGalacticMatrix();
  const gc = radecToGalactic(266.40510, -28.93617);
  ok('centro galactico mapeia para l≈0, b≈0',
    (gc.l < 0.05 || gc.l > 359.95) && Math.abs(gc.b) < 0.05,
    `l = ${gc.l.toFixed(4)}°, b = ${gc.b.toFixed(4)}°`);
  const ngp = radecToGalactic(192.85948, 27.12825);
  near('polo norte galactico -> b = 90°', ngp.b, 90, 1e-5);
  // matriz ortogonal
  let orth = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let s = 0;
    for (let k = 0; k < 3; k++) s += m[i + k * 3] * m[j + k * 3];
    orth = Math.max(orth, Math.abs(s - (i === j ? 1 : 0)));
  }
  ok('matriz galactica e ortonormal', orth < 1e-14, `desvio maximo = ${orth.toExponential(2)}`);
}

/* ================================================================== */
section('Algebra vetorial');

{
  const q = Quat.fromAxisAngle(new Vec3(0, 0, 1), Math.PI / 2);
  const v = new Vec3(1, 0, 0).applyQuat(q);
  near('rotacao de 90° em torno de z: x -> y', v.y, 1, 1e-12);
  near('rotacao preserva norma', v.length(), 1, 1e-12);
  const b = Quat.lookAlong(new Vec3(0, 0, 1), new Vec3(0, 1, 0));
  near('lookAlong aponta +z corretamente', b.forward().z, 1, 1e-9);
  const q2 = Quat.fromAxisAngle(new Vec3(1, 2, 3), 1.1);
  const inv = q2.conjugate();
  const back = new Vec3(0.3, -0.7, 0.2).applyQuat(q2).applyQuat(inv);
  ok('conjugado desfaz a rotacao', back.distanceTo(new Vec3(0.3, -0.7, 0.2)) < 1e-12);

  // conversao BL <-> cartesiana
  for (const a of [0, 0.5, 0.99]) {
    const c = blToCartesian(7.3, 0.83, 2.1, a);
    const bl = cartesianToBL(c.x, c.y, c.z, a);
    ok(`BL <-> cartesiano ida e volta (a=${a})`,
      Math.abs(bl.r - 7.3) < 1e-9 && Math.abs(bl.theta - 0.83) < 1e-9,
      `r = ${bl.r.toFixed(10)}, theta = ${bl.theta.toFixed(10)}`);
  }
}

/* ================================================================== */
section('Tetrade ZAMO: transformacoes coordenada-local');

{
  for (const [r, th, ph, a, beta] of [
    [30, 1.1, 0.4, 0, [0.08, -0.03, 0.21]],
    [7, Math.PI / 2, -1.2, 0.8, [-0.12, 0.04, 0.31]],
    [2.2, 0.7, 2.4, 0.999, [0.03, 0.02, -0.18]],
  ]) {
    const cart = zamoVelocityToCartesianCoordinate(beta, r, th, ph, a);
    const back = cartesianCoordinateVelocityToZamo(cart, r, th, ph, a).v;
    ok(`ZAMO -> coordenada -> ZAMO preserva beta (r=${r}, a=${a})`,
      Math.hypot(back[0] - beta[0], back[1] - beta[1], back[2] - beta[2]) < 2e-10,
      `erro = ${Math.hypot(back[0] - beta[0], back[1] - beta[1], back[2] - beta[2]).toExponential(2)}`);
  }
  const r = 4, th = 1.2, ph = 0.5, a = 0.9;
  const restBL = zamoVelocityToCoordinate([0, 0, 0], r, th, a);
  const restCart = blVelocityToCartesian(restBL, r, th, ph, a);
  const local = cartesianCoordinateVelocityToZamo(restCart, r, th, ph, a).v;
  near('ZAMO em repouso local gira com omega e tem beta=0', Math.hypot(...local), 0, 1e-11);
  near('lapse tende a 1 no limite assintotico', zamoFrame(1e7, 0.9, 0.99).alpha, 1, 2e-7);
}

/* ================================================================== */
section('Sombra de Kerr: spin e inclinacao');

{
  for (const inc of [0.15, 0.7, Math.PI / 2]) {
    const pts = K.shadowOutline(0, inc, 128);
    const err = Math.max(...pts.map(([x, y]) => Math.abs(Math.hypot(x, y) - 3 * Math.sqrt(3))));
    ok(`Schwarzschild circular para inclinacao ${(inc * 180 / Math.PI).toFixed(0)} graus`, err < 1e-10);
  }
  for (const a of [0.3, 0.9, 0.999]) for (const inc of [0.2, 0.8, 1.55]) {
    const pts = K.shadowOutline(a, inc, 192);
    ok(`contorno finito e fechado (a=${a}, i=${inc.toFixed(2)})`,
      pts.length > 30 && pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  }
}

/* ================================================================== */
section('Acrecao: Page-Thorne e compatibilidade instrumental');

{
  const p = novikovThorneProfile(0.9, true, null, 80, 64);
  near('fluxo Page-Thorne zera na ISCO (torque nulo)', p.normalized[0], 0, 1e-12);
  ok('perfil Page-Thorne e positivo e normalizado', Math.max(...p.normalized) > 0.999 && p.normalized.every((x) => x >= 0));
  near('Page-Thorne tende ao disco Newtoniano longe', novikovThorneCorrection(1e4, 0.9, true, 2048), 1, 0.025);
  ok('EHT rejeita disco fino', !diskBandCompatibility('nt', 'eht230', 'eht2017').compatible);
  ok('EHT aceita somente RIAF em 230 GHz', diskBandCompatibility('riaf', 'eht230', 'eht2017').compatible);
}

/* ================================================================== */
section('Transitorios: TDE, inspiral, gate NR e ringdown');

{
  const tde = tidalDisruptionEstimate({ blackHoleMass: 1e6 * C.Msun, starMass: C.Msun, starRadius: C.Rsun, beta: 1 });
  ok('estrela solar e rompida fora do horizonte por BH de 1e6 Msol', tde.disruptedOutsideHorizon && !tde.directCapture);
  const swallowed = tidalDisruptionEstimate({ blackHoleMass: 1e9 * C.Msun, starMass: C.Msun, starRadius: C.Rsun, beta: 1 });
  ok('estrela solar e engolida antes de TDE por BH de 1e9 Msol', !swallowed.disruptedOutsideHorizon || swallowed.directCapture);
  near('fallback obedece t^-5/3', fallbackRate(2 * tde.fallbackTime, tde) / fallbackRate(tde.fallbackTime, tde), Math.pow(2, -5 / 3), 1e-12);

  const b = binaryInspiral({ m1: 36 * C.Msun, m2: 29 * C.Msun, frequency: 30, distance: 410e6 * C.pc });
  ok('inspiral aumenta frequencia e tem strain plausivel', b.dfdt > 0 && b.strain > 1e-22 && b.strain < 1e-20, `h=${b.strain.toExponential(3)}`);
  ok('30 Hz ainda esta no inspiral para 65 Msol', b.phase === 'inspiral-pn' && b.iscoFrequency > 30);
  const q = kerrRingdown220(62 * C.Msun, 0.68);
  ok('QNM 220 de remanescente estelar cai na banda LIGO', q.frequency > 200 && q.frequency < 300 && q.dampingTime > 0.003 && q.dampingTime < 0.01,
    `f=${q.frequency.toFixed(1)} Hz, tau=${q.dampingTime.toFixed(4)} s`);
  const nr = new NumericalRelativityCatalog();
  ok('catalogo NR rejeita serie sem procedencia', !nr.add({ id: 'fake', time: [0, 1], strain: [0, 1] }) && !nr.available);
  ok('catalogo NR aceita serie validada estruturalmente', nr.add({ id: 'fixture', source: 'fixture de teste', time: [0,1,2,3,4,5,6,7], strain: [0,1,0,-1,0,1,0,-1] }));
}

/* ================================================================== */
section('Robustez de estado, tempo e exportacao');

{
  const settings = new SettingsManager();
  const mass0 = settings.get('bh.massSun');
  ok('setting numerico rejeita NaN', settings.set('bh.massSun', NaN) === false
    && settings.get('bh.massSun') === mass0);
  ok('setting de opcoes rejeita valor desconhecido', settings.set('render.quality', 'impossivel') === false
    && settings.get('render.quality') === 'medium');
  ok('setting booleano nao converte string "false" em true', settings.set('physics.limitToC', 'false') === false
    && settings.get('physics.limitToC') === true);
  ok('importacao exige versao conhecida', settings.fromJSON({ version: 99, values: {} }) === false);
  ok('importacao valida e limita campos pelo schema', settings.fromJSON({
    version: 1, profile: 'realistic', values: { 'bh.spin': 9, 'render.quality': 'invalido' },
  }) && settings.get('bh.spin') === 0.999 && settings.get('render.quality') === 'medium'
    && settings.lastImportReport.rejected.includes('render.quality'));
  ok('qualidade legada qhd migra para MEDIUM', settings.fromJSON({
    version: 1, values: { 'render.quality': 'qhd' },
  }, { strict: true }) && settings.get('render.quality') === 'medium');
  const spinBeforeStrict = settings.get('bh.spin');
  ok('importacao estrita e transacional', settings.fromJSON({
    version: 1, values: { 'bh.spin': 0.5, 'render.quality': 'invalido' },
  }, { strict: true }) === false && settings.get('bh.spin') === spinBeforeStrict);

  const time = new TimeManager();
  time.scale = 1e12;
  time.tick(1000);
  time.tick(1050);
  const requested = time.requestedDtCoord;
  time.limitCoordinateStep(12);
  near('limitador temporal registra somente o intervalo integrado', time.coordinate, 12, 1e-12, ' s');
  ok('limitador temporal preserva o intervalo solicitado no diagnostico', requested > 1e9 && time.stepLimited);

  const p5k = planCapture(5120, 2880, 2, 512);
  ok('plano 5K e aceito e contabiliza todos os ladrilhos', p5k.safe && p5k.tiles === p5k.cols * p5k.rows
    && p5k.rays === 5120 * 2880 * 4, `${p5k.tiles} ladrilhos, ${(p5k.estimatedPeakBytes / 1048576).toFixed(0)} MiB`);
  const huge = planCapture(15360, 8640, 3, 512);
  ok('captura extrema e bloqueada antes de alocar o canvas', !huge.safe
    && huge.estimatedPeakBytes > 384 * 1048576, huge.reasons.join('; '));
}

/* ================================================================== */

function dirLocal(r, theta, phi, a, cartDir) {
  const basis = zamoBasisCartesian(r, theta, phi, a);
  const d = cartDir.normalized();
  return [
    d.x * basis.er.x + d.y * basis.er.y + d.z * basis.er.z,
    d.x * basis.eh.x + d.y * basis.eh.y + d.z * basis.eh.z,
    d.x * basis.ep.x + d.y * basis.ep.y + d.z * basis.ep.z,
  ];
}

/* ---------------- relatorio ---------------- */
console.log('');
for (const [mark, name, detail] of results) {
  if (mark === '—') { console.log(`\n${name}`); continue; }
  const color = mark === '✓' ? '\x1b[32m' : '\x1b[31m';
  console.log(`  ${color}${mark}\x1b[0m ${name}${detail ? `\n      \x1b[90m${detail}\x1b[0m` : ''}`);
}
console.log(`\n  ${pass} passou, ${fail} falhou\n`);
process.exit(fail ? 1 : 0);
