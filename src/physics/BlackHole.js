/**
 * Buraco negro de Kerr em unidades do SI.
 *
 * Encapsula a geometria exata (KerrMetric.js, em unidades geometrizadas)
 * e expoe todas as grandezas em metros / quilogramas / segundos, alem do
 * modelo de disco de acrecao.
 */

import { C, rGrav, rSchwarzschild, eddingtonLuminosity, eddingtonAccretionRate,
         hawkingTemperature, hawkingEvaporationTime } from '../core/Constants.js';
import * as K from './KerrMetric.js';
import { Quat, Vec3, clamp } from '../core/MathUtils.js';

export class BlackHole {
  /**
   * @param {object} p
   * @param {number} p.mass        massa em kg
   * @param {number} p.spin        a* adimensional em [0, 0.999]
   * @param {number} p.diskInner   raio interno do disco em r_g (padrao: ISCO)
   * @param {number} p.diskOuter   raio externo do disco em r_g
   * @param {number} p.eddingtonRatio  L/L_Edd  (define a taxa de acrecao)
   */
  constructor(p = {}) {
    this.name = p.name ?? 'Personalizado';
    this.id = p.id ?? 'custom';
    this.mass = p.mass ?? 10 * C.Msun;
    this.spin = clamp(p.spin ?? 0.7, 0, 0.9999);
    this.prograde = p.prograde ?? true;

    // orientacao do eixo de rotacao (o disco fica sempre no plano equatorial:
    // efeito Bardeen-Petterson alinha discos internos ao equador do buraco negro).
    this.tiltDeg = p.tiltDeg ?? 0;      // inclinacao do eixo em relacao a +Z do mundo
    this.tiltAzimuthDeg = p.tiltAzimuthDeg ?? 0;

    // disco
    this.diskEnabled = p.diskEnabled ?? true;
    this.diskModel = p.diskModel ?? 'nt';
    this.diskInner = p.diskInner ?? null;      // null => usa a ISCO
    this.diskOuter = p.diskOuter ?? 24;        // r_g
    this.diskThickness = p.diskThickness ?? 0.06;  // H/R
    this.diskDensity = p.diskDensity ?? 1.0;   // multiplicador de opacidade/emissao
    this.eddingtonRatio = p.eddingtonRatio ?? 0.1;
    this.diskTempScale = p.diskTempScale ?? 1.0;
    this.turbulence = p.turbulence ?? 1.0;
    // Expoente do brilho superficial: 3 = disco fino (Novikov-Thorne),
    // ~1.5 = fluxo quente opticamente fino (RIAF). Nao afeta a cor.
    this.emisSlope = p.emisSlope ?? 3.0;

    // jatos
    this.jetsEnabled = p.jetsEnabled ?? false;
    this.jetPower = p.jetPower ?? 1.0;
    this.jetOpening = p.jetOpening ?? 6;        // graus
    this.jetLength = p.jetLength ?? 400;        // r_g

    this.position = p.position ? Vec3.fromArray(p.position) : Vec3.zero();
    this._update();
  }

  _update() {
    const a = this.spin;
    this.rg = rGrav(this.mass);
    this.rs = rSchwarzschild(this.mass);
    this.aLength = a * this.rg;

    // --- geometria (em r_g, exata) ---
    this.rHorizon = K.horizonOuter(a);
    this.rHorizonInner = K.horizonInner(a);
    this.rPhotonPro = K.photonSphere(a, true);
    this.rPhotonRetro = K.photonSphere(a, false);
    this.rPhotonPolar = a > 1e-4 ? K.photonSpherePolar(a) : 3;
    this.rIsco = K.isco(a, this.prograde);
    this.rMarginallyBound = K.marginallyBound(a, this.prograde);
    this.rErgoEq = K.ergosphere(a, Math.PI / 2);
    this.omegaH = K.horizonAngularVelocity(a);          // geometrico
    this.horizonArea = K.horizonArea(a) * this.rg ** 2; // m^2
    this.irreducibleMass = K.irreducibleMassFraction(a) * this.mass;
    this.spinEnergy = K.rotationalEnergyFraction(a) * this.mass * C.c2; // J extraiveis
    this.efficiency = K.diskEfficiency(a, this.prograde);

    // --- termodinamica ---
    this.hawkingT = hawkingTemperature(this.mass);
    this.evaporationTime = hawkingEvaporationTime(this.mass);
    this.lEdd = eddingtonLuminosity(this.mass);
    this.mdotEdd = eddingtonAccretionRate(this.mass, Math.max(0.01, this.efficiency));
    this.mdot = this.mdotEdd * this.eddingtonRatio;
    this.luminosity = this.efficiency * this.mdot * C.c2;

    // --- disco ---
    this.rDiskIn = this.diskInner ?? this.rIsco;
    this.rDiskOut = Math.max(this.rDiskIn * 1.2, this.diskOuter);
    this.diskPeakT = this._peakTemperature();

    // --- sombra ---
    this.shadow = K.shadowRadii(a, Math.PI / 2);

    // --- orientacao ---
    const tilt = (this.tiltDeg * Math.PI) / 180;
    const az = (this.tiltAzimuthDeg * Math.PI) / 180;
    const axis = new Vec3(-Math.sin(az), Math.cos(az), 0);
    this.orientation = tilt === 0 ? Quat.identity() : Quat.fromAxisAngle(axis, tilt);
    this.spinAxis = new Vec3(0, 0, 1).applyQuat(this.orientation);
  }

  /** Reaplica os parametros derivados apos alterar massa/spin/disco */
  set(props) {
    Object.assign(this, props);
    this.spin = clamp(this.spin, 0, 0.9999);
    this._update();
    return this;
  }

  /* ---------------- conversoes ---------------- */
  /** metros -> r_g */
  toRg(meters) { return meters / this.rg; }
  /** r_g -> metros */
  toMeters(rg) { return rg * this.rg; }
  /** tempo geometrico (r_g/c) -> segundos */
  geoTimeToSeconds(tg) { return (tg * this.rg) / C.c; }
  /** rad/tempo-geometrico -> rad/s */
  geoOmegaToSI(w) { return (w * C.c) / this.rg; }

  /* ---------------- grandezas em SI ---------------- */
  get horizonRadius() { return this.rHorizon * this.rg; }
  get photonSphereRadius() { return this.rPhotonPro * this.rg; }
  get iscoRadius() { return this.rIsco * this.rg; }
  get shadowRadius() { return this.shadow.mean * this.rg; }
  get ergosphereRadius() { return this.rErgoEq * this.rg; }
  /** Omega_H em rad/s */
  get horizonSpinRate() { return this.geoOmegaToSI(this.omegaH); }
  /** Periodo de rotacao do horizonte [s] */
  get horizonSpinPeriod() { return this.omegaH > 0 ? (2 * Math.PI) / this.horizonSpinRate : Infinity; }

  /** Densidade media dentro do horizonte (curiosidade didatica) [kg/m^3] */
  get meanDensity() {
    const R = this.horizonRadius;
    return this.mass / ((4 / 3) * Math.PI * R ** 3);
  }

  /* ---------------- observador ---------------- */

  /**
   * Dilatacao temporal dtau/dt de um observador ESTATICO a raio r (metros).
   * Exato em Kerr; NaN dentro da ergosfera (onde nao existe observador estatico).
   */
  staticDilation(rMeters, theta = Math.PI / 2) {
    return K.staticTimeDilation(this.toRg(rMeters), theta, this.spin);
  }

  /** dtau/dt do ZAMO (existe ate o horizonte) */
  zamoDilation(rMeters, theta = Math.PI / 2) {
    return K.zamo(this.toRg(rMeters), theta, this.spin).alpha;
  }

  /** Redshift gravitacional z observado do infinito para emissao estatica em r */
  gravitationalRedshift(rMeters, theta = Math.PI / 2) {
    const d = this.staticDilation(rMeters, theta);
    return Number.isFinite(d) && d > 0 ? 1 / d - 1 : Infinity;
  }

  /** Velocidade angular kepleriana em r [rad/s] */
  keplerOmegaSI(rMeters) {
    const r = this.toRg(rMeters);
    return this.geoOmegaToSI(K.keplerOmega(r, this.spin, this.prograde));
  }

  /** Velocidade orbital circular medida por ZAMO local [m/s] */
  orbitalVelocity(rMeters) {
    const r = this.toRg(rMeters);
    if (r <= this.rPhotonPro) return NaN;
    const Om = K.keplerOmega(r, this.spin, this.prograde);
    return K.orbitVelocityZAMO(r, this.spin, Om) * C.c;
  }

  /** Periodo orbital medido no infinito [s] */
  orbitalPeriod(rMeters) {
    const w = Math.abs(this.keplerOmegaSI(rMeters));
    return w > 0 ? (2 * Math.PI) / w : Infinity;
  }

  /** dtau/dt de um orbitador circular em r */
  orbitDilation(rMeters) {
    const r = this.toRg(rMeters);
    const Om = K.keplerOmega(r, this.spin, this.prograde);
    return K.orbitTimeDilation(r, this.spin, Om);
  }

  /**
   * Aceleracao propria necessaria para pairar estatico em r (Schwarzschild).
   *   a = GM / (r^2 sqrt(1 - r_s/r))
   * STATUS: EXATO para a = 0; APROXIMACAO para a > 0 (ignora arraste).
   */
  hoverAcceleration(rMeters) {
    const f = 1 - this.rs / rMeters;
    if (f <= 0) return Infinity;
    return (C.G * this.mass) / (rMeters * rMeters * Math.sqrt(f));
  }

  /** Velocidade de escape newtoniana (referencia didatica) [m/s] */
  escapeVelocity(rMeters) {
    return Math.min(C.c, Math.sqrt((2 * C.G * this.mass) / rMeters));
  }

  /**
   * Gradiente de mare radial (estiramento) para separacao dL:
   *   Delta a = 2GM dL / r^3
   * STATUS: EXATO em Schwarzschild para queda radial (autovalor do tensor de
   * mare, independente da velocidade de queda). APROXIMACAO para a > 0.
   */
  tidalStretch(rMeters, dL = 1) {
    return (2 * C.G * this.mass * dL) / rMeters ** 3;
  }

  /** Compressao transversal (metade do estiramento, sinal oposto) */
  tidalSqueeze(rMeters, dL = 1) {
    return -(C.G * this.mass * dL) / rMeters ** 3;
  }

  /**
   * Raio onde a mare atinge um limiar de aceleracao diferencial.
   * @param {number} threshold  aceleracao diferencial [m/s^2]
   * @param {number} dL         separacao [m] (ex.: 1.8 m = altura humana)
   */
  tidalRadius(threshold, dL = 1.8) {
    return Math.cbrt((2 * C.G * this.mass * dL) / threshold);
  }

  /** Raio de espaguetificacao: 10 g de diferenca ao longo de 1,8 m */
  get spaghettificationRadius() {
    return this.tidalRadius(10 * C.g0, 1.8);
  }

  /** true se a espaguetificacao letal ocorre ANTES do horizonte */
  get spaghettifiesOutsideHorizon() {
    return this.spaghettificationRadius > this.horizonRadius;
  }

  /* ---------------- disco de acrecao ---------------- */

  /**
   * Perfil de temperatura efetiva do disco fino (Shakura & Sunyaev 1973,
   * forma newtoniana com condicao de contorno de torque nulo em r_in):
   *
   *   sigma T^4 = 3 G M Mdot / (8 pi r^3) * [1 - sqrt(r_in/r)]
   *
   * STATUS: APROXIMACAO. O tratamento relativistico completo (Novikov-Thorne
   * 1973) inclui fatores de correcao de ordem unitaria que dependem de a*.
   * O expoente T ~ r^-3/4 e a escala T ~ M^-1/4 estao corretos.
   */
  diskTemperature(rMeters) {
    const rin = this.rDiskIn * this.rg;
    if (rMeters <= rin) return 0;
    const f = 1 - Math.sqrt(rin / rMeters);
    const flux = (3 * C.G * this.mass * this.mdot * f) / (8 * Math.PI * rMeters ** 3);
    return this.diskTempScale * Math.pow(Math.max(0, flux) / C.sigmaSB, 0.25);
  }

  /** Temperatura maxima do disco (ocorre em r = (49/36) r_in) */
  _peakTemperature() {
    if (this.diskModel === 'riaf') return 1e10;
    const rin = this.rDiskIn * this.rg;
    return this.diskTemperature((49 / 36) * rin);
  }

  /** Frequencia/comprimento de onda de pico (lei de Wien) */
  get diskPeakWavelength() {
    if (this.diskModel === 'riaf') return 1.3e-3;
    return this.diskPeakT > 0 ? C.b_wien / this.diskPeakT : Infinity;
  }

  /** Faixa espectral dominante do disco, em texto */
  get diskBand() {
    if (this.diskModel === 'riaf') return 'radio/submilimetrico (RIAF parametrico)';
    const l = this.diskPeakWavelength;
    if (l > 1e-3) return 'radio/microondas';
    if (l > 7e-7) return 'infravermelho';
    if (l > 4e-7) return 'visivel';
    if (l > 1e-8) return 'ultravioleta';
    if (l > 1e-11) return 'raios X';
    return 'raios gama';
  }

  /* ---------------- angulos aparentes ---------------- */

  /** Raio angular da sombra visto de uma distancia D [rad] */
  shadowAngularRadius(D) {
    return Math.asin(Math.min(1, this.shadowRadius / Math.max(D, this.shadowRadius)));
  }

  /** Resumo textual para o painel */
  describe() {
    return {
      nome: this.name,
      massa_Msun: this.mass / C.Msun,
      spin: this.spin,
      rs_m: this.rs,
      horizonte_m: this.horizonRadius,
      isco_rg: this.rIsco,
      sombra_rg: this.shadow.mean,
      eficiencia: this.efficiency,
      T_disco_pico_K: this.diskPeakT,
      banda: this.diskBand,
      modelo_disco: this.diskModel,
      L_Edd_W: this.lEdd,
    };
  }
}
