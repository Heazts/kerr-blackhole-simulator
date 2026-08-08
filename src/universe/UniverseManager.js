/**
 * UniverseManager — corpos do sistema local, suas orbitas e o empacotamento
 * para a GPU.
 *
 * Modelo orbital: conicas ospitaladas (patched conics) hierarquicas — cada
 * corpo orbita seu pai com elementos keplerianos exatos, mais a precessao
 * relativistica do periastro aplicada analiticamente.
 *
 * FIDELIDADE:
 *   [EXATO]      solucao de dois corpos (Kepler), lei do inverso do quadrado.
 *   [APROXIMADO] perturbacoes mutuas entre planetas ignoradas; precessao
 *                relativistica aplicada como termo secular de 1a ordem
 *                (dw/dt = 6 pi GM / (a c^2 (1-e^2) T)).
 */

import { C } from '../core/Constants.js';
import { Vec3, makeRNG, clamp, rad } from '../core/MathUtils.js';
import { OrbitalElements } from '../physics/OrbitalMechanics.js';
import * as SP from './StellarPhysics.js';
import { blackbodyRGB } from '../physics/RelativitySystem.js';

let _uid = 0;

export class Body {
  constructor(p) {
    this.id = ++_uid;
    this.name = p.name ?? `Objeto-${this.id}`;
    this.kind = p.kind ?? 'rocky';        // star | rocky | gas | moon | compact | blackhole
    this.mass = p.mass ?? 0;
    this.radius = p.radius ?? 1;
    this.temperature = p.temperature ?? 0;
    this.luminosity = p.luminosity ?? 0;  // W
    this.albedo = p.albedo ?? 0.3;
    this.color = p.color ?? [0.6, 0.6, 0.6];
    this.atmosphere = p.atmosphere ?? 0;  // espessura como fracao do raio
    this.rotationPeriod = p.rotationPeriod ?? 86400;
    this.axisTilt = p.axisTilt ?? 0;
    this.axis = p.axis ?? new Vec3(0, 0, 1);
    this.phase = p.phase ?? 0;
    this.seed = p.seed ?? Math.random() * 1000;
    this.parent = p.parent ?? null;
    this.elements = p.elements ?? null;
    this.position = p.position ? p.position.clone() : Vec3.zero();
    this.velocity = p.velocity ? p.velocity.clone() : Vec3.zero();
    this.precessionRate = 0;              // rad/s no argumento do periastro
    this.description = p.description ?? '';
    this.spectral = p.spectral ?? '';
  }

  /** Densidade media [kg/m^3] */
  get density() { return this.mass / ((4 / 3) * Math.PI * this.radius ** 3); }
  /** Gravidade de superficie [m/s^2] */
  get surfaceGravity() { return (C.G * this.mass) / this.radius ** 2; }
  /** Velocidade de escape da superficie [m/s] */
  get escapeVelocity() { return Math.sqrt((2 * C.G * this.mass) / this.radius); }
  /** Luminosidade em unidades solares */
  get luminositySun() { return this.luminosity / C.Lsun; }

  get typeIndex() {
    switch (this.kind) {
      case 'star': return 0;
      case 'rocky': return 1;
      case 'gas': return 2;
      case 'compact': return 3;
      case 'moon': return 4;
      default: return 1;
    }
  }
}

export class UniverseManager {
  constructor() {
    /** @type {Body[]} */
    this.bodies = [];
    this.blackHole = null;
    this.time = 0;             // tempo de coordenada acumulado [s]
    this.sceneName = '';
    this.sceneNote = '';
  }

  clear() {
    this.bodies.length = 0;
    this.time = 0;
  }

  add(body) { this.bodies.push(body); return body; }

  /** Corpos que emitem luz propria */
  get lightSources() {
    return this.bodies.filter((b) => b.luminosity > 0);
  }

  /**
   * Gera um sistema estelar proceduralmente e o posiciona em `origin`.
   * @param {object} o
   */
  generateStarSystem(o = {}) {
    const {
      seed = 1234,
      origin = Vec3.zero(),
      velocity = Vec3.zero(),
      name = 'Sistema',
      starOverride = null,
      planetCount = null,
      parent = null,
    } = o;

    const rng = makeRNG(seed);
    const s = starOverride ?? SP.randomMainSequenceStar(rng);

    const star = this.add(new Body({
      name: `${name}`,
      kind: 'star',
      mass: s.massSun * C.Msun,
      radius: s.radiusSun * C.Rsun,
      temperature: s.temperature,
      luminosity: (s.luminositySun ?? SP.mainSequenceLuminosity(s.massSun)) * C.Lsun,
      color: blackbodyRGB(s.temperature),
      rotationPeriod: 25 * C.day * (1 + rng()),
      position: origin.clone(),
      velocity: velocity.clone(),
      seed: rng() * 1000,
      parent,
      description: 'Estrela',
    }));
    star.spectral = SP.spectralLabel(star);
    star.ageSeconds = s.ageSeconds ?? 4.6e9 * C.yr;

    const n = planetCount ?? (2 + Math.floor(rng() * 6));
    const hz = SP.habitableZone(star.luminosity / C.Lsun);
    let a = Math.max(SP.dustSublimationRadius(star.luminosity / C.Lsun) * 2.5, 0.12 * C.AU);

    for (let i = 0; i < n; i++) {
      // espacamento tipo Titius-Bode com dispersao
      a *= 1.5 + rng() * 1.1;
      const e = Math.pow(rng(), 3) * 0.28;
      const inc = rad((rng() - 0.5) * 7);
      const teq = SP.equilibriumTemperature(star.luminosity / C.Lsun, a);
      const isGas = a > hz.outer * 1.4 && rng() < 0.65;

      let radius, mass, color, atmo, kind;
      if (isGas) {
        kind = 'gas';
        mass = (12 + rng() * 300) * C.Mearth;
        radius = C.Rjup * (0.75 + rng() * 0.55);
        const t = rng();
        color = t < 0.4 ? [0.78, 0.68, 0.52] : t < 0.7 ? [0.55, 0.68, 0.82] : [0.72, 0.60, 0.72];
        atmo = 0.045;
      } else {
        kind = 'rocky';
        mass = (0.05 + rng() * 4) * C.Mearth;
        radius = C.Rearth * Math.pow(mass / C.Mearth, 0.27);
        const inHZ = a > hz.inner && a < hz.outer;
        color = inHZ
          ? [0.42, 0.58, 0.42]
          : teq > 500 ? [0.72, 0.52, 0.35] : [0.62, 0.58, 0.55];
        atmo = inHZ ? 0.020 : rng() < 0.4 ? 0.010 : 0.0;
      }

      const p = this.add(new Body({
        name: `${name} ${romanize(i + 1)}`,
        kind,
        mass, radius, color,
        atmosphere: atmo,
        albedo: isGas ? 0.5 : 0.25 + rng() * 0.25,
        temperature: teq,
        rotationPeriod: (6 + rng() * 60) * 3600 * (rng() < 0.1 ? -1 : 1),
        axis: tiltedAxis(rad((rng() - 0.5) * 50)),
        parent: star,
        seed: rng() * 1000,
        description: isGas ? 'Gigante gasoso' : 'Planeta rochoso',
      }));
      p.elements = new OrbitalElements({
        a, e, i: inc,
        Omega: rng() * 2 * Math.PI,
        omega: rng() * 2 * Math.PI,
        M0: rng() * 2 * Math.PI,
        mu: C.G * (star.mass + mass),
      });
      p.precessionRate = relativisticPrecession(p.elements);
      p.equilibriumTemp = teq;

      // luas
      const moons = isGas ? Math.floor(rng() * 4) : (rng() < 0.35 ? 1 : 0);
      let ma = radius * (2.5 + rng() * 3);
      for (let k = 0; k < moons; k++) {
        ma *= 1.6 + rng() * 1.4;
        const mr = radius * (0.12 + rng() * 0.25);
        const mm = mass * (1e-4 + rng() * 3e-3);
        const moon = this.add(new Body({
          name: `${p.name}-${String.fromCharCode(97 + k)}`,
          kind: 'moon',
          mass: mm, radius: mr,
          color: [0.52, 0.50, 0.48],
          albedo: 0.12,
          rotationPeriod: 1e9,
          parent: p,
          seed: rng() * 1000,
          description: 'Lua',
        }));
        moon.elements = new OrbitalElements({
          a: ma, e: rng() * 0.05, i: rad((rng() - 0.5) * 12),
          Omega: rng() * 2 * Math.PI, omega: rng() * 2 * Math.PI, M0: rng() * 2 * Math.PI,
          mu: C.G * (mass + mm),
        });
      }
    }
    this.updateOrbits(0);
    return star;
  }

  /** Adiciona um objeto compacto (ana branca / estrela de neutrons) */
  addCompact(kind, o = {}) {
    const t = kind === 'neutron' ? SP.EXOTIC.neutronStar() : SP.EXOTIC.whiteDwarf();
    const radius = t.radiusSun * C.Rsun;
    const L = 4 * Math.PI * radius ** 2 * C.sigmaSB * t.temperature ** 4;
    const b = this.add(new Body({
      name: o.name ?? t.label,
      kind: 'compact',
      mass: t.massSun * C.Msun,
      radius,
      temperature: t.temperature,
      luminosity: L,
      color: blackbodyRGB(Math.min(t.temperature, 40000)),
      rotationPeriod: kind === 'neutron' ? 0.033 : 3600,
      position: (o.position ?? Vec3.zero()).clone(),
      velocity: (o.velocity ?? Vec3.zero()).clone(),
      parent: o.parent ?? null,
      description: t.label,
    }));
    if (o.elements) {
      b.elements = o.elements;
      b.precessionRate = relativisticPrecession(o.elements);
    }
    return b;
  }

  /**
   * Coloca um corpo em orbita kepleriana ao redor de `parent`.
   */
  orbit(body, parent, { a, e = 0, i = 0, Omega = 0, omega = 0, M0 = 0 }) {
    body.parent = parent;
    body.elements = new OrbitalElements({
      a, e, i, Omega, omega, M0,
      mu: C.G * (parent.mass + body.mass),
    });
    body.precessionRate = relativisticPrecession(body.elements);
    return body;
  }

  /** Avanca o tempo e recalcula as posicoes hierarquicas */
  update(dt) {
    this.time += dt;
    this.updateOrbits(this.time);
    for (const b of this.bodies) {
      if (b.rotationPeriod !== 0 && isFinite(b.rotationPeriod)) {
        b.phase = ((this.time / b.rotationPeriod) * 2 * Math.PI) % (2 * Math.PI);
      }
    }
  }

  updateOrbits(t) {
    // ordena por profundidade hierarquica para que o pai ja esteja atualizado
    const depth = (b) => { let d = 0, p = b.parent; while (p) { d++; p = p.parent; } return d; };
    const sorted = [...this.bodies].sort((x, y) => depth(x) - depth(y));
    for (const b of sorted) {
      if (!b.elements || !b.parent) continue;
      const el = b.elements;
      if (b.precessionRate) el.omega = (el.omega0 ??= el.omega) + b.precessionRate * t;
      const st = el.stateAt(t);
      b.position.copy(b.parent.position).add(st.position);
      b.velocity.copy(b.parent.velocity).add(st.velocity);
    }
  }

  /** Corpo mais proximo de um ponto */
  nearest(pos, exclude = null) {
    let best = null, bd = Infinity;
    for (const b of this.bodies) {
      if (b === exclude) continue;
      const d = pos.distanceTo(b.position) - b.radius;
      if (d < bd) { bd = d; best = b; }
    }
    return { body: best, distance: bd };
  }

  find(name) { return this.bodies.find((b) => b.name === name) ?? null; }

  /**
   * Seleciona e empacota os corpos mais relevantes para a GPU.
   * Criterio de relevancia: tamanho angular aparente + contribuicao luminosa.
   * (Level of detail: corpos com tamanho angular abaixo de um pixel sao
   *  descartados; as estrelas sempre entram por serem fontes de luz.)
   *
   * @param {Vec3} camPos
   * @param {FloatingOriginSystem} fo
   * @param {number} maxCount
   * @param {number} pixelAngle  radianos por pixel
   */
  packForGPU(camPos, fo, maxCount, pixelAngle) {
    const scored = [];
    for (const b of this.bodies) {
      const d = Math.max(camPos.distanceTo(b.position), 1);
      const ang = b.radius / d;
      const isLight = b.luminosity > 0;
      // luminosidade aparente relativa (para nao descartar o sol do sistema)
      const flux = isLight ? b.luminosity / (d * d) : 0;
      if (!isLight && ang < pixelAngle * 0.35) continue;
      scored.push({ b, score: ang + (isLight ? Math.log10(1 + flux) * 1e-4 + 1e-3 : 0), d });
    }
    scored.sort((x, y) => y.score - x.score);
    const list = scored.slice(0, maxCount);

    const n = list.length;
    const pos = new Float32Array(maxCount * 4);
    const A = new Float32Array(maxCount * 4);
    const B = new Float32Array(maxCount * 4);
    const Cc = new Float32Array(maxCount * 4);
    const tmp = new Vec3();

    for (let i = 0; i < n; i++) {
      const b = list[i].b;
      fo.toBodyUnits(b.position, tmp);
      pos[i * 4] = tmp.x; pos[i * 4 + 1] = tmp.y; pos[i * 4 + 2] = tmp.z;
      pos[i * 4 + 3] = fo.scalarToBodyUnits(b.radius);

      A[i * 4] = b.typeIndex;
      A[i * 4 + 1] = b.temperature;
      A[i * 4 + 2] = b.luminositySun;
      A[i * 4 + 3] = b.seed;

      B[i * 4] = b.color[0]; B[i * 4 + 1] = b.color[1]; B[i * 4 + 2] = b.color[2];
      B[i * 4 + 3] = b.atmosphere;

      const ax = b.axis.normalized();
      Cc[i * 4] = ax.x; Cc[i * 4 + 1] = ax.y; Cc[i * 4 + 2] = ax.z;
      Cc[i * 4 + 3] = b.phase;
    }
    return { count: n, pos, A, B, C: Cc, list: list.map((x) => x.b) };
  }
}

/* ------------------------------------------------------------------ */

function romanize(n) {
  const r = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return r[n - 1] ?? String(n);
}

function tiltedAxis(tilt) {
  return new Vec3(Math.sin(tilt), 0, Math.cos(tilt)).normalize();
}

/**
 * Precessao relativistica do periastro (1PN):
 *   Delta omega por orbita = 6 pi G M / (a c^2 (1 - e^2))
 * Convertida em taxa secular [rad/s]. Para Mercurio da 43"/seculo.
 */
export function relativisticPrecession(el) {
  const dwPerOrbit = (6 * Math.PI * el.mu) / (el.a * C.c2 * (1 - el.e * el.e));
  return dwPerOrbit / el.period;
}

export { Body as UniverseBody };
