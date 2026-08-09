/**
 * SimulationManager — orquestra fisica, universo, controle e diagnostico.
 * Nao desenha nada: o Renderer le o estado daqui.
 */

import { C } from './Constants.js';
import { Vec3, Quat, clamp } from './MathUtils.js';
import { bus } from './EventBus.js';
import { TimeManager } from './TimeManager.js';
import { SettingsManager } from './SettingsManager.js';
import { PerformanceManager } from './PerformanceManager.js';
import { FloatingOriginSystem } from './FloatingOriginSystem.js';
import { SaveSystem } from './SaveSystem.js';

import { BlackHole } from '../physics/BlackHole.js';
import { GravitySystem } from '../physics/GravitySystem.js';
import { RelativitySystem } from '../physics/RelativitySystem.js';
import { predictKerrTrajectory, predictNewtonianTrajectory, classifyOrbit } from '../physics/OrbitalMechanics.js';
import * as K from '../physics/KerrMetric.js';
import { TransientSystem } from '../physics/TransientModels.js';
import { cameraObserverFrame } from '../physics/ObserverFrame.js';

import { UniverseManager, Body } from '../universe/UniverseManager.js';
import { BH_PRESETS, presetById, presetToBlackHoleParams, PROFILES } from '../universe/Presets.js';
import { EXOTIC } from '../universe/StellarPhysics.js';

import { SpaceshipController, SHIP_MODES } from '../control/SpaceshipController.js';
import { CameraController } from '../control/CameraController.js';

export class SimulationManager {
  constructor() {
    this.settings = new SettingsManager();
    this.time = new TimeManager();
    this.perf = new PerformanceManager(this.settings);
    this.fo = new FloatingOriginSystem();
    this.gravity = new GravitySystem();
    this.relativity = new RelativitySystem();
    this.transients = new TransientSystem(this.settings);
    this.universe = new UniverseManager();
    this.blackHole = new BlackHole({ mass: 1e6 * C.Msun, spin: 0.9 });
    this.ship = new SpaceshipController(this.settings, this.gravity);
    this.camera = new CameraController(this.settings);
    this.save = new SaveSystem(this);

    this.mode = SHIP_MODES.SHIP;
    this.presetId = 'sgrA';
    this.diagnostics = {};
    this.trajectory = null;
    this.navTargets = [];
    this.targetIndex = 0;
    this.alerts = [];
    this.comparison = [];

    bus.on('settings:changed', (k) => this._onSettingChanged(k));
  }

  /* ------------------------------------------------------------------ */
  /*  Cena                                                               */
  /* ------------------------------------------------------------------ */

  loadPreset(id, opts = {}) {
    const p = presetById(id);
    this.presetId = p.id;
    this.blackHole = new BlackHole(presetToBlackHoleParams(p));

    // reflete o preset nas configuracoes (para a interface ficar coerente)
    const s = this.settings;
    s.set('bh.massSun', p.massSun, true);
    s.set('bh.spin', p.spin, true);
    s.set('bh.tiltDeg', p.tiltDeg ?? 0, true);
    s.set('disk.eddington', p.eddingtonRatio, true);
    s.set('disk.model', p.diskModel ?? (p.eddingtonRatio < 1e-3 ? 'riaf' : 'nt'), true);
    s.set('disk.outer', p.diskOuter, true);
    s.set('disk.thickness', p.diskThickness, true);
    s.set('disk.emisSlope', p.emisSlope ?? 3.0, true);
    s.set('jets.enabled', !!p.jets, true);

    this._buildScene(p);

    if (!opts.keepShip) this._placeObserver(p);
    this.time.reset();
    this.ship.properTime = 0;
    this.ship.coordinateTime = 0;
    this.buildComparison();
    bus.emit('sim:preset', p, this.blackHole);   // o Renderer reinicia a auto-exposicao
    return p;
  }

  /** Aplica um buraco negro personalizado a partir das configuracoes */
  applyCustomBlackHole() {
    const s = this.settings;
    this.presetId = 'custom';
    this.blackHole.set({
      name: 'Personalizado',
      id: 'custom',
      mass: s.get('bh.massSun') * C.Msun,
      spin: s.get('bh.spin'),
      prograde: s.get('bh.prograde'),
      tiltDeg: s.get('bh.tiltDeg'),
      tiltAzimuthDeg: s.get('bh.tiltAzimuth'),
      eddingtonRatio: s.get('disk.eddington'),
      diskModel: s.get('disk.model'),
      diskInner: s.get('disk.inner') > 0 ? s.get('disk.inner') : null,
      diskOuter: s.get('disk.outer'),
      diskThickness: s.get('disk.thickness'),
      diskDensity: s.get('disk.density'),
      diskTempScale: s.get('disk.tempScale'),
      turbulence: s.get('disk.turbulence'),
      emisSlope: s.get('disk.emisSlope'),
      diskEnabled: s.get('disk.enabled'),
      jetsEnabled: s.get('jets.enabled'),
      jetPower: s.get('jets.power'),
      jetOpening: s.get('jets.opening'),
      jetLength: s.get('jets.length'),
    });
    this.buildComparison();
    bus.emit('sim:bhchanged', this.blackHole);
  }

  _buildScene(p) {
    const u = this.universe;
    u.clear();
    u.sceneName = p.name;
    u.sceneNote = p.note;

    const bh = this.blackHole;
    bh.position.set(0, 0, 0);

    // O buraco negro entra na hierarquia orbital como um corpo-proxy fixo:
    // ele nao se move, entao nao precisa de elementos proprios.
    const bhProxy = {
      position: bh.position, velocity: Vec3.zero(), mass: bh.mass, parent: null,
      name: bh.name,
    };
    this.bhProxy = bhProxy;

    // Uma estrela companheira em orbita larga do buraco negro, e um sistema
    // planetario ao redor dela. A distancia e escolhida para que a orbita seja
    // estavel e para que o buraco negro ainda apareca com tamanho angular util.
    const aStar = Math.max(2.5e5 * bh.rg, 60 * C.AU);
    const star = u.generateStarSystem({
      seed: hashStr(p.id),
      name: nameForScene(p.id),
      origin: new Vec3(aStar, 0, 0),
      planetCount: 5,
    });
    u.orbit(star, bhProxy, { a: aStar, e: 0.12, i: 0.28, Omega: 0.6, omega: 1.1, M0: 0.0 });

    // objetos compactos proximos, para comparacao de escalas
    const ns = u.addCompact('neutron', {
      name: 'Estrela de neutrons',
      position: new Vec3(0, aStar * 1.9, aStar * 0.35),
    });
    u.orbit(ns, bhProxy, { a: aStar * 2.0, e: 0.35, i: -0.5, Omega: 2.2, omega: 0.4, M0: 2.0 });

    const wd = u.addCompact('white', {
      name: 'Ana branca',
      position: new Vec3(-aStar * 1.35, aStar * 0.2, -aStar * 0.5),
    });
    u.orbit(wd, bhProxy, { a: aStar * 1.45, e: 0.2, i: 0.9, Omega: 4.0, omega: 2.6, M0: 4.1 });

    u.updateOrbits(0);
    this._buildNavTargets();
  }

  _buildNavTargets() {
    this.navTargets = [
      { name: `${this.blackHole.name} (horizonte)`, get position() { return this.__bh.position; }, __bh: this.blackHole,
        standoff: () => this.blackHole.rg * 30, isBH: true },
      ...this.universe.bodies.map((b) => ({
        name: b.name, body: b,
        get position() { return this.body.position; },
        standoff: () => b.radius * 6,
      })),
    ];
    this.targetIndex = 0;
  }

  _placeObserver(p) {
    const bh = this.blackHole;
    const d = (p.startDistanceRg ?? 150) * bh.rg;
    const tilt = 0.42;   // observador levemente acima do plano do disco
    const pos = new Vec3(
      d * Math.cos(tilt) * Math.cos(0.9),
      d * Math.cos(tilt) * Math.sin(0.9),
      d * Math.sin(tilt),
    ).applyQuat(bh.orientation);
    this.ship.position.copy(pos);
    this.ship.regime = 'newton';
    this.ship.geo = null;
    // orbita circular equatorial se existir nesse raio, senao repouso
    if (d / bh.rg > bh.rIsco * 1.4) {
      this.ship.insertCircularOrbit(bh, this.universe.bodies);
    } else {
      this.ship.velocity.set(0, 0, 0);
    }
    const look = Vec3.sub(bh.position, this.ship.position).normalize();
    this.ship.orientation.copy(Quat.lookAlong(look, bh.spinAxis));
    this.camera.attachCockpit();
  }

  setMode(m) {
    this.mode = m;
    this.ship.mode = m;
    if (m === SHIP_MODES.SCIENCE) {
      this.camera.attachOrbit(
        { position: this.blackHole.position, velocity: Vec3.zero() },
        Math.max(this.ship.position.distanceTo(this.blackHole.position), this.blackHole.rg * 40),
      );
    } else {
      this.camera.attachCockpit();
    }
    bus.emit('sim:mode', m);
  }

  applyProfile(name) {
    this.settings.applyProfile(name, PROFILES);
    bus.emit('sim:profile', name, PROFILES[name]);
  }

  /* ------------------------------------------------------------------ */
  /*  Passo                                                              */
  /* ------------------------------------------------------------------ */

  update(nowMs) {
    const s = this.settings;
    this.time.scale = Math.pow(10, s.get('time.scale'));
    this.time.paused = s.get('time.paused');
    let dt = this.time.tick(nowMs);

    this.relativity.enableAberration = s.get('relativity.aberration');
    this.relativity.enableDoppler = s.get('relativity.doppler');
    this.relativity.enableBeaming = s.get('relativity.beaming');
    this.relativity.strength = s.get('relativity.strength');
    this.gravity.mode = s.get('physics.gravityMode');

    if (dt > 0) {
      // O avanço solicitado pode ser enorme (até 1e12 ×). Resolve no máximo
      // 24 passos de 2% da escala dinâmica local e registra a limitação, em vez
      // de aumentar silenciosamente o passo e tornar o resultado dependente do FPS.
      const bh = this.blackHole;
      const r = this.ship.position.distanceTo(bh.position);
      const tDyn = Math.max(1e-6, Math.sqrt(r ** 3 / (C.G * Math.max(bh.mass, 1))));
      const maxPhysicalStep = tDyn * 0.02;
      dt = this.time.limitCoordinateStep(maxPhysicalStep * 24);
      const n = clamp(Math.ceil(dt / maxPhysicalStep), 1, 24);
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        this.universe.update(h);
        this.ship.update(h, {
          blackHole: bh,
          gravityBodies: this._gravityBodies(),
          universe: this.universe,
        });
      }
      // o interruptor existe para iniciantes: desliga-lo faz os dois relogios
      // andarem juntos, o que e fisicamente FALSO mas menos confuso
      this.time.setDilation(s.get('relativity.timeDilation') ? this.ship.dilation : 1);
    }

    this.transients.update(dt, this.blackHole);

    this.camera.update(this.time.dtWall, this.ship);
    this.fo.update(this.camera.position, this.universe.bodies);
    this.computeDiagnostics();

    if (s.get('ui.trajectory')) this.updateTrajectory();
    else this.trajectory = null;
  }

  _gravityBodies() {
    const bh = this.blackHole;
    const list = this.universe.bodies.filter((b) => b.mass > 0);
    list.push({
      position: bh.position,
      mass: bh.mass,
      spinS: bh.spinAxis.clone().mul((bh.spin * C.G * bh.mass * bh.mass) / C.c),
    });
    return list;
  }

  /* ------------------------------------------------------------------ */
  /*  Diagnostico cientifico                                             */
  /* ------------------------------------------------------------------ */

  computeDiagnostics() {
    const bh = this.blackHole;
    const ship = this.ship;
    const d = {};

    // O observador e a camera. No cockpit ela coincide com a linha de mundo
    // da nave; no modo cientifico ela representa uma tetrade ZAMO local.
    const rel = Vec3.sub(this.camera.position, bh.position);
    const r = rel.length();
    d.distance = r;
    d.rRg = r / bh.rg;
    d.toHorizon = r - bh.horizonRadius;
    d.insideErgo = d.rRg < K.ergosphere(bh.spin, this._theta(rel));
    d.insideHorizon = d.rRg <= bh.rHorizon;

    // coordenadas Boyer-Lindquist
    const inv = bh.orientation.conjugate();
    const p = rel.clone().applyQuat(inv).mul(1 / bh.rg);
    const rho2 = p.lengthSq(), a2 = bh.spin ** 2;
    const dd = rho2 - a2;
    const rBL = Math.sqrt(Math.max(1e-12, 0.5 * (dd + Math.sqrt(dd * dd + 4 * a2 * p.z * p.z))));
    d.bl = {
      r: rBL,
      theta: Math.acos(clamp(p.z / rBL, -1, 1)),
      phi: Math.atan2(p.y, p.x),
    };

    const observer = cameraObserverFrame(this.camera, bh);
    d.beta = Math.min(0.999999999, Math.hypot(...observer.beta));
    d.speed = d.beta * C.c;
    d.gamma = RelativitySystem.gamma(d.beta);
    d.properAccel = this.camera.mount === 'cockpit' ? ship.lastAccelMag : bh.hoverAcceleration(r);
    d.regime = this.camera.mount === 'orbit' ? 'zamo-event' : ship.regime;
    d.observerKind = observer.kind;

    // dilatacao temporal
    d.dilationGrav = observer.zamo.alpha;
    d.dilationKin = 1 / d.gamma;
    d.dilation = this.camera.mount === 'orbit' ? observer.zamo.alpha : ship.dilation;
    d.redshift = observer.zamo.alpha > 0 ? 1 / observer.zamo.alpha - 1 : Infinity;

    // gravidade aparente e orbita
    d.hoverAccel = bh.hoverAcceleration(r);
    d.escapeVelocity = bh.escapeVelocity(r);
    d.orbitalVelocity = d.rRg > bh.rPhotonPro ? bh.orbitalVelocity(r) : NaN;
    d.orbitalPeriod = bh.orbitalPeriod(r);

    // mares
    d.tidal1m = bh.tidalStretch(r, 1);
    d.tidalHuman = bh.tidalStretch(r, 1.8);
    d.spagRadius = bh.spaghettificationRadius;
    d.spagOutside = bh.spaghettifiesOutsideHorizon;

    // corpo mais proximo
    const near = this.universe.nearest(this.camera.position);
    d.nearest = near.body;
    d.nearestDistance = near.distance;

    // classificacao orbital
    // A classificacao orbital pertence a linha de mundo da nave. Em modo
    // cientifico `rel` aponta para o evento da camera ZAMO e nao para a nave.
    const shipRel = Vec3.sub(ship.position, bh.position);
    d.orbit = classifyOrbit(bh, shipRel, ship.velocity);

    d.fps = this.perf.fps;
    d.steps = this.perf.maxSteps;
    d.timeStepLimited = this.time.stepLimited;
    d.timeRequested = this.time.requestedDtCoord;
    d.timeIntegrated = this.time.dtCoord;
    d.bodyUnit = this.fo.bodyUnit;

    this.diagnostics = d;
    this._updateAlerts(d);
    return d;
  }

  _theta(rel) {
    const inv = this.blackHole.orientation.conjugate();
    const p = rel.clone().applyQuat(inv).normalize();
    return Math.acos(clamp(p.z, -1, 1));
  }

  _updateAlerts(d) {
    const a = [];
    if (this.settings.get('physics.tidalWarn')) {
      if (d.tidalHuman > 100 * C.g0) a.push({ level: 'crit', text: 'MARE LETAL — ESPAGUETIFICACAO' });
      else if (d.tidalHuman > 5 * C.g0) a.push({ level: 'warn', text: 'FORCAS DE MARE PERIGOSAS' });
    }
    if (d.insideHorizon) a.push({ level: 'crit', text: 'DENTRO DO HORIZONTE — SEM RETORNO' });
    else if (d.rRg < this.blackHole.rPhotonPro) a.push({ level: 'crit', text: 'ABAIXO DA ESFERA DE FOTONS' });
    else if (d.rRg < this.blackHole.rIsco) a.push({ level: 'warn', text: 'ABAIXO DA ISCO — NAO HA ORBITA ESTAVEL' });
    if (d.insideErgo && !d.insideHorizon) a.push({ level: 'info', text: 'DENTRO DA ERGOSFERA — ARRASTE OBRIGATORIO' });
    if (d.beta > 0.5) a.push({ level: 'info', text: `v = ${(d.beta).toFixed(3)} c` });
    if (d.dilation < 0.5) a.push({ level: 'info', text: `TEMPO LOCAL A ${(d.dilation * 100).toFixed(1)}% DO EXTERNO` });
    if (d.timeStepLimited) {
      const pct = 100 * d.timeIntegrated / Math.max(d.timeRequested, 1e-30);
      a.push({ level: 'info', text: `AVANCO TEMPORAL LIMITADO — ${pct.toFixed(3)}% INTEGRADO` });
    }
    for (const w of this.ship.warnings) a.push({ level: 'crit', text: w });
    this.alerts = a;
  }

  /* ------------------------------------------------------------------ */
  /*  Trajetoria prevista                                                */
  /* ------------------------------------------------------------------ */

  updateTrajectory() {
    const bh = this.blackHole;
    const rel = Vec3.sub(this.ship.position, bh.position);
    if (rel.length() / bh.rg < 5000) {
      this.trajectory = predictKerrTrajectory(bh, rel, this.ship.velocity, { steps: 900 });
      this.trajectory.frame = 'bh';
    } else {
      this.trajectory = predictNewtonianTrajectory(
        this.ship.position, this.ship.velocity, this._gravityBodies(), this.gravity,
        { steps: 600, dt: Math.max(1, this.time.dtCoord * 40) });
      this.trajectory.frame = 'world';
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Navegacao                                                          */
  /* ------------------------------------------------------------------ */

  cycleTarget(dir = 1) {
    if (!this.navTargets.length) return null;
    this.targetIndex = (this.targetIndex + dir + this.navTargets.length) % this.navTargets.length;
    return this.navTargets[this.targetIndex];
  }
  get currentTarget() { return this.navTargets[this.targetIndex] ?? null; }

  engageAutopilot() {
    const t = this.currentTarget;
    if (!t) return false;
    this.ship.engageAutopilot(
      { position: t.position },
      typeof t.standoff === 'function' ? t.standoff() : t.standoff,
    );
    return true;
  }

  /* ------------------------------------------------------------------ */
  /*  Modo comparacao                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Tabela comparativa calculada analiticamente com as formulas exatas de Kerr,
   * para um observador de referencia a 30 r_g de cada buraco negro.
   */
  buildComparison() {
    const rows = [];
    const OBS_RG = 30;
    const list = [...BH_PRESETS];
    if (this.presetId === 'custom') {
      list.push({ id: 'custom', name: 'Personalizado',
        massSun: this.blackHole.mass / C.Msun, spin: this.blackHole.spin,
        eddingtonRatio: this.blackHole.eddingtonRatio, diskOuter: this.blackHole.diskOuter,
        diskThickness: this.blackHole.diskThickness });
    }
    for (const p of list) {
      const bh = new BlackHole(presetToBlackHoleParams(p));
      const r = OBS_RG * bh.rg;
      rows.push({
        id: p.id,
        name: p.name,
        massSun: bh.mass / C.Msun,
        spin: bh.spin,
        rs: bh.rs,
        horizon: bh.horizonRadius,
        shadow: bh.shadowRadius,
        isco: bh.rIsco,
        iscoM: bh.iscoRadius,
        photon: bh.rPhotonPro,
        efficiency: bh.efficiency,
        dilation30: bh.staticDilation(r),
        tidal30: bh.tidalStretch(r, 1.8),
        spagRadius: bh.spaghettificationRadius,
        spagOutside: bh.spaghettifiesOutsideHorizon,
        diskT: bh.diskPeakT,
        band: bh.diskBand,
        orbitalPeriod: bh.orbitalPeriod(r),
        hawkingT: bh.hawkingT,
        current: p.id === this.presetId,
      });
    }
    this.comparison = rows;
    return rows;
  }

  _onSettingChanged(k) {
    if (k === '*' && this.presetId !== 'custom') {
      this.blackHole.set({ diskModel: this.settings.get('disk.model') });
    }
    if (k === '*' || k.startsWith('bh.') || k.startsWith('disk.') || k.startsWith('jets.')) {
      if (this.presetId === 'custom') this.applyCustomBlackHole();
      else if (k !== '*') this._patchBlackHole(k);
    }
    if (k === '*' || k.startsWith('render.')) this.perf.syncFromSettings();
  }

  /** Ajustes finos que nao exigem virar "personalizado" */
  _patchBlackHole(k) {
    const s = this.settings;
    const bh = this.blackHole;
    const map = {
      'bh.spin': () => bh.set({ spin: s.get('bh.spin') }),
      'bh.tiltDeg': () => bh.set({ tiltDeg: s.get('bh.tiltDeg') }),
      'bh.tiltAzimuth': () => bh.set({ tiltAzimuthDeg: s.get('bh.tiltAzimuth') }),
      'bh.massSun': () => bh.set({ mass: s.get('bh.massSun') * C.Msun }),
      'bh.prograde': () => bh.set({ prograde: s.get('bh.prograde') }),
      'disk.enabled': () => bh.set({ diskEnabled: s.get('disk.enabled') }),
      'disk.model': () => bh.set({ diskModel: s.get('disk.model') }),
      'disk.inner': () => bh.set({ diskInner: s.get('disk.inner') > 0 ? s.get('disk.inner') : null }),
      'disk.outer': () => bh.set({ diskOuter: s.get('disk.outer') }),
      'disk.thickness': () => bh.set({ diskThickness: s.get('disk.thickness') }),
      'disk.density': () => bh.set({ diskDensity: s.get('disk.density') }),
      'disk.eddington': () => bh.set({ eddingtonRatio: s.get('disk.eddington') }),
      'disk.tempScale': () => bh.set({ diskTempScale: s.get('disk.tempScale') }),
      'disk.turbulence': () => bh.set({ turbulence: s.get('disk.turbulence') }),
      'disk.emisSlope': () => bh.set({ emisSlope: s.get('disk.emisSlope') }),
      'jets.enabled': () => bh.set({ jetsEnabled: s.get('jets.enabled') }),
      'jets.power': () => bh.set({ jetPower: s.get('jets.power') }),
      'jets.opening': () => bh.set({ jetOpening: s.get('jets.opening') }),
      'jets.length': () => bh.set({ jetLength: s.get('jets.length') }),
    };
    map[k]?.();
    if (map[k]) { this.buildComparison(); bus.emit('sim:bhchanged', bh); }
  }
}

/* ------------------------------------------------------------------ */

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function nameForScene(id) {
  const names = {
    sgrA: 'S-Prime', m87: 'Virgo-A2', stellar10: 'Cygnus-Beta',
    stellar100: 'IMBH-Nova', smbh1e6: 'Kappa Draconis', smbh1e9: 'Quasar-Prime',
    gargantua: 'Miller', schwarzschild: 'Karl',
  };
  return names[id] ?? 'Sistema Alfa';
}

export { SHIP_MODES, PROFILES, BH_PRESETS };
