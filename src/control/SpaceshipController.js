/**
 * SpaceshipController — dinamica da nave em seis graus de liberdade.
 *
 * NAO HA AERODINAMICA. Nao existe arrasto, sustentacao nem "nariz aponta para
 * onde voa". Desligar os motores mantem a velocidade (primeira lei de Newton).
 * Rotacao e translacao sao independentes: da para voar de re olhando para frente.
 *
 * DOIS REGIMES DINAMICOS
 *
 *   'newton' (longe do buraco negro, r > R_gr):
 *       gravidade newtoniana + correcoes 1PN + Lense-Thirring,
 *       integracao da velocidade pela formula relativistica
 *         dv/dt = (1/gamma) [a - (v.a) v/c^2]
 *       que garante |v| < c para qualquer empuxo e qualquer duracao. [EXATO em RR]
 *
 *   'gr' (r <= R_gr):
 *       GEODESICA TEMPORAL EXATA DE KERR, integrada em tempo proprio pelo
 *       mesmo hamiltoniano usado no ray tracer. O empuxo entra por separacao
 *       de operadores (Strang splitting de 1a ordem): a cada passo aplica-se
 *       o impulso proprio no referencial ZAMO local e reconstroi-se a
 *       geodesica. [EXATO na queda livre; APROXIMADO no acoplamento do empuxo]
 *
 * A troca de regime acontece com histerese em torno de R_gr para nao oscilar.
 */

import { C } from '../core/Constants.js';
import { Vec3, Quat, clamp } from '../core/MathUtils.js';
import { RelativitySystem } from '../physics/RelativitySystem.js';
import {
  initState, rk4Step, stateToLocalVelocity, cartesianToBL, blToCartesian,
  zamoBasisCartesian, horizonOuter,
} from '../physics/KerrGeodesic.js';
import { inverseMetric } from '../physics/KerrMetric.js';

export const SHIP_MODES = { FREE: 'free', SHIP: 'ship', SCIENCE: 'science' };

export class SpaceshipController {
  constructor(settings, gravity) {
    this.settings = settings;
    this.gravity = gravity;

    this.position = new Vec3(0, 0, 0);       // m, mundo absoluto
    this.velocity = new Vec3(0, 0, 0);       // m/s, dx/dt de coordenada
    this.orientation = Quat.identity();
    this.angularVelocity = new Vec3(0, 0, 0); // rad/s no referencial do corpo

    this.throttle = 0;                        // 0..1
    this.thrustInput = new Vec3(0, 0, 0);     // eixos do corpo (x=direita, y=cima, z=frente)
    this.properAcceleration = new Vec3(0, 0, 0);
    this.lastAccelMag = 0;

    this.properTime = 0;
    this.coordinateTime = 0;
    this.dilation = 1;                        // dtau/dt

    this.mode = SHIP_MODES.SHIP;
    this.regime = 'newton';
    this.geo = null;                          // estado geodesico quando regime = 'gr'

    this.autopilot = { active: false, target: null, standoff: 0, phase: 'idle', cruise: 0.1 * C.c };
    this.inertialDamping = false;

    this.grRadiusRg = 3000;                   // fronteira entre regimes, em r_g
    this.warnings = [];
  }

  /* ------------------------------------------------------------------ */
  /*  Consulta                                                           */
  /* ------------------------------------------------------------------ */

  get speed() { return this.velocity.length(); }
  get beta() { return this.speed / C.c; }
  get gamma() { return RelativitySystem.gamma(this.beta); }
  get forward() { return this.orientation.forward(); }
  get right() { return this.orientation.right(); }
  get up() { return this.orientation.up(); }

  /* ------------------------------------------------------------------ */
  /*  Entradas                                                           */
  /* ------------------------------------------------------------------ */

  setThrust(x, y, z) { this.thrustInput.set(x, y, z); }

  applyTorque(pitch, yaw, roll, dt) {
    const rate = this.settings.get('ship.rcsRate');
    this.angularVelocity.x += pitch * rate * dt * 3;
    this.angularVelocity.y += yaw * rate * dt * 3;
    this.angularVelocity.z += roll * rate * dt * 3;
  }

  /** Rotacao instantanea do mouse (nao passa pelo RCS: e mira, nao propulsao) */
  applyLook(dx, dy) {
    const s = this.settings.get('ship.mouseSens') * 0.0022;
    const inv = this.settings.get('ship.invertY') ? -1 : 1;
    this.orientation.mul(Quat.fromAxisAngle(new Vec3(1, 0, 0), -dy * s * inv));
    this.orientation.mul(Quat.fromAxisAngle(new Vec3(0, 1, 0), -dx * s));
    this.orientation.normalize();
  }

  killRotation() { this.angularVelocity.set(0, 0, 0); }

  /* ------------------------------------------------------------------ */
  /*  Passo de simulacao                                                 */
  /* ------------------------------------------------------------------ */

  /**
   * @param {number} dt      passo de tempo de COORDENADA [s]
   * @param {object} ctx     { blackHole, bodies, universe }
   */
  update(dt, ctx) {
    if (dt <= 0) return;
    this.warnings.length = 0;

    // --- rotacao (com amortecimento do RCS) ---
    const damp = this.settings.get('ship.damping');
    const w = this.angularVelocity;
    if (w.lengthSq() > 0) {
      const k = Math.exp(-damp * Math.min(dt, 0.1));
      const step = Math.min(dt, 0.1);
      this.orientation.mul(Quat.fromAxisAngle(new Vec3(1, 0, 0), w.x * step));
      this.orientation.mul(Quat.fromAxisAngle(new Vec3(0, 1, 0), w.y * step));
      this.orientation.mul(Quat.fromAxisAngle(new Vec3(0, 0, 1), w.z * step));
      this.orientation.normalize();
      w.mul(k);
      if (w.lengthSq() < 1e-12) w.set(0, 0, 0);
    }

    // --- empuxo proprio no referencial do mundo ---
    const maxA = this.settings.get('ship.maxThrust');
    const ti = this.thrustInput;
    let aProper = Vec3.zero();
    if (ti.lengthSq() > 0) {
      const b = this.orientation;
      aProper = b.right().mul(ti.x)
        .addScaled(b.up(), ti.y)
        .addScaled(b.forward(), ti.z);
      const l = aProper.length();
      if (l > 1) aProper.mul(1 / l);
      aProper.mul(maxA * this.throttle);
    }
    this.properAcceleration.copy(aProper);
    this.lastAccelMag = aProper.length();

    if (this.autopilot.active) this._autopilot(dt, ctx);

    if (this.mode === SHIP_MODES.FREE) {
      this._stepFree(dt, aProper);
      return;
    }

    const bh = ctx.blackHole;
    const rToBH = bh ? this.position.distanceTo(bh.position) : Infinity;
    const rRg = bh ? rToBH / bh.rg : Infinity;

    // troca de regime com histerese
    if (this.regime === 'newton' && rRg < this.grRadiusRg) this._enterGR(bh);
    else if (this.regime === 'gr' && rRg > this.grRadiusRg * 1.2) this._exitGR(bh);

    if (this.regime === 'gr') this._stepGR(dt, aProper, bh);
    else this._stepNewton(dt, aProper, ctx);

    this.coordinateTime += dt;
  }

  /* ---------------- modo livre (sem gravidade) ---------------- */
  _stepFree(dt, aProper) {
    if (aProper.lengthSq() > 0) {
      const dv = RelativitySystem.properAccelToCoordAccel(this.velocity, aProper).mul(dt);
      this.velocity.add(dv);
    }
    if (this.inertialDamping) this.velocity.mul(Math.exp(-2.5 * dt));
    this._clampToC();
    this.position.addScaled(this.velocity, dt);
    this.dilation = 1 / this.gamma;
    this.properTime += dt * this.dilation;
    this.coordinateTime += dt;
  }

  /* ---------------- regime newtoniano / 1PN ---------------- */
  _stepNewton(dt, aProper, ctx) {
    const bodies = ctx.gravityBodies ?? [];
    let acc = this.gravity.accelerationAt(this.position, this.velocity, bodies);

    if (aProper.lengthSq() > 0) {
      acc.add(RelativitySystem.properAccelToCoordAccel(this.velocity, aProper));
    }
    if (this.inertialDamping) {
      const brake = this.velocity.clone().mul(-Math.min(3, this.settings.get('ship.maxThrust') / Math.max(this.speed, 1)));
      acc.add(RelativitySystem.properAccelToCoordAccel(this.velocity, brake));
    }

    // leapfrog (kick-drift-kick) — estavel para orbitas longas
    this.velocity.addScaled(acc, 0.5 * dt);
    this._clampToC();
    this.position.addScaled(this.velocity, dt);
    const acc2 = this.gravity.accelerationAt(this.position, this.velocity, bodies);
    if (aProper.lengthSq() > 0) {
      acc2.add(RelativitySystem.properAccelToCoordAccel(this.velocity, aProper));
    }
    this.velocity.addScaled(acc2, 0.5 * dt);
    this._clampToC();

    // dilatacao: cinematica + gravitacional (campo fraco)
    const bh = ctx.blackHole;
    let gravFactor = 1;
    if (bh) {
      const r = this.position.distanceTo(bh.position);
      const f = 1 - bh.rs / r;
      gravFactor = f > 0 ? Math.sqrt(f) : 0;
    }
    this.dilation = clamp(gravFactor / this.gamma, 0, 1);
    this.properTime += dt * this.dilation;
  }

  _clampToC() {
    if (!this.settings.get('physics.limitToC')) return;
    const v = this.speed;
    const vmax = C.c * 0.9999999;
    if (v > vmax) this.velocity.mul(vmax / v);
  }

  /* ---------------- regime de relatividade geral ---------------- */

  _enterGR(bh) {
    const inv = bh.orientation.conjugate();
    const p = Vec3.sub(this.position, bh.position).applyQuat(inv).mul(1 / bh.rg);
    const v = this.velocity.clone().applyQuat(inv).mul(1 / C.c);
    const { r, theta, phi } = cartesianToBL(p.x, p.y, p.z, bh.spin);
    const basis = zamoBasisCartesian(r, theta, phi, bh.spin);
    const n = [
      v.x * basis.er.x + v.y * basis.er.y + v.z * basis.er.z,
      v.x * basis.eh.x + v.y * basis.eh.y + v.z * basis.eh.z,
      v.x * basis.ep.x + v.y * basis.ep.y + v.z * basis.ep.z,
    ];
    const sp = Math.hypot(n[0], n[1], n[2]);
    if (sp >= 0.999999) { const k = 0.999999 / sp; n[0] *= k; n[1] *= k; n[2] *= k; }
    this.geo = initState(r, theta, phi, bh.spin, n, true);
    this.regime = 'gr';
  }

  _exitGR(bh) {
    this._syncFromGeo(bh);
    this.geo = null;
    this.regime = 'newton';
  }

  _stepGR(dt, aProper, bh) {
    const s = this.geo;
    if (!s) { this.regime = 'newton'; return; }

    // 1) empuxo: impulso proprio no referencial ZAMO local
    if (aProper.lengthSq() > 0 || this.inertialDamping) {
      const loc = stateToLocalVelocity(s);
      const inv = bh.orientation.conjugate();
      const basis = zamoBasisCartesian(s.r, s.theta, s.phi, bh.spin);
      const aBH = aProper.clone().applyQuat(inv);
      const aLocal = new Vec3(
        aBH.x * basis.er.x + aBH.y * basis.er.y + aBH.z * basis.er.z,
        aBH.x * basis.eh.x + aBH.y * basis.eh.y + aBH.z * basis.eh.z,
        aBH.x * basis.ep.x + aBH.y * basis.ep.y + aBH.z * basis.ep.z,
      );
      let vLocal = new Vec3(loc.v[0] * C.c, loc.v[1] * C.c, loc.v[2] * C.c);
      if (this.inertialDamping) {
        const sp = vLocal.length();
        if (sp > 1) {
          aLocal.addScaled(vLocal.clone().mul(1 / sp),
            -Math.min(this.settings.get('ship.maxThrust'), sp / Math.max(dt, 1e-3)));
        }
      }
      const dtLocal = dt * Math.max(loc.dtaudt, 1e-6) * Math.max(loc.gamma, 1);
      const dv = RelativitySystem.properAccelToCoordAccel(vLocal, aLocal).mul(dtLocal);
      vLocal.add(dv);
      const b = vLocal.length() / C.c;
      const n = b > 0.9999999
        ? vLocal.clone().mul(0.9999999 / b / C.c).toArray()
        : vLocal.clone().mul(1 / C.c).toArray();
      this.geo = initState(s.r, s.theta, s.phi, bh.spin, n, true);
    }

    // 2) queda livre: geodesica exata, integrada em tempo proprio
    const g = this.geo;
    const loc = stateToLocalVelocity(g);
    const dtaudt = clamp(loc.dtaudt, 0, 1);
    this.dilation = dtaudt;

    // dt de coordenada -> dtau ; limitado para nao atravessar o horizonte num salto
    const rp = horizonOuter(bh.spin);
    const dtGeo = (dt * C.c) / bh.rg;                 // dt em unidades geometricas
    let dtau = dtGeo * dtaudt;
    const maxTau = 0.06 * Math.max(g.r - rp, 1e-3);
    const nSub = Math.min(48, Math.max(1, Math.ceil(dtau / Math.max(maxTau, 1e-6))));
    const h = dtau / nSub;
    for (let i = 0; i < nSub; i++) {
      if (g.r <= rp * 1.0001) break;
      rk4Step(g, h);
    }
    this.properTime += (dtau * bh.rg) / C.c;

    this._syncFromGeo(bh);

    if (g.r <= rp * 1.002) this.warnings.push('HORIZONTE DE EVENTOS ATRAVESSADO');
  }

  /** Converte o estado geodesico de volta para posicao/velocidade no mundo */
  _syncFromGeo(bh) {
    const g = this.geo;
    if (!g) return;
    const c = blToCartesian(g.r, g.theta, g.phi, bh.spin);
    this.position.set(c.x * bh.rg, c.y * bh.rg, c.z * bh.rg)
      .applyQuat(bh.orientation).add(bh.position);

    const ig = inverseMetric(g.r, g.theta, bh.spin);
    const ut  = -ig.tt * g.E + ig.tp * g.L;
    const ur  =  ig.rr * g.pr;
    const uth =  ig.hh * g.pth;
    const uph = -ig.tp * g.E + ig.pp * g.L;
    if (ut > 1e-12) {
      const basis = zamoBasisCartesian(g.r, g.theta, g.phi, bh.spin);
      const R = Math.sqrt(g.r * g.r + bh.spin * bh.spin);
      const st = Math.sin(g.theta), ct = Math.cos(g.theta);
      const nr = Math.sqrt((g.r * g.r / (R * R)) * st * st + ct * ct);
      const nh = Math.sqrt(R * R * ct * ct + g.r * g.r * st * st);
      const np = R * st;
      const v = new Vec3(0, 0, 0)
        .addScaled(Vec3.fromArray([basis.er.x, basis.er.y, basis.er.z]), (ur / ut) * nr)
        .addScaled(Vec3.fromArray([basis.eh.x, basis.eh.y, basis.eh.z]), (uth / ut) * nh)
        .addScaled(Vec3.fromArray([basis.ep.x, basis.ep.y, basis.ep.z]), (uph / ut) * np);
      this.velocity.copy(v.mul(C.c)).applyQuat(bh.orientation);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Manobras                                                           */
  /* ------------------------------------------------------------------ */

  /** Insere em orbita circular ao redor do corpo dominante no raio atual */
  insertCircularOrbit(bh, bodies) {
    const dom = this._dominant(bh, bodies);
    if (!dom) return false;
    const rel = Vec3.sub(this.position, dom.position);
    const r = rel.length();
    if (dom.isBH) {
      if (r / bh.rg <= bh.rIsco) return false;
      const axis = bh.spinAxis;
      let dir = axis.cross(rel);
      if (dir.lengthSq() < 1e-20) dir = new Vec3(1, 0, 0).cross(rel);
      dir.normalize();
      const rho = rel.rejectFrom(axis).length();
      const Om = bh.keplerOmegaSI(r);
      this.velocity.copy(dir.mul(Om * rho));
    } else {
      const v = Math.sqrt((C.G * dom.mass) / r);
      let dir = new Vec3(0, 0, 1).cross(rel);
      if (dir.lengthSq() < 1e-20) dir = new Vec3(1, 0, 0).cross(rel);
      this.velocity.copy(dir.normalize().mul(v));
    }
    if (this.regime === 'gr') this._enterGR(bh);
    return true;
  }

  /** Zera a velocidade em relacao ao corpo dominante */
  fullStop(bh, bodies) {
    const dom = this._dominant(bh, bodies);
    this.velocity.copy(dom && !dom.isBH ? dom.velocity.clone() : Vec3.zero());
    if (this.regime === 'gr') this._enterGR(bh);
  }

  _dominant(bh, bodies) {
    let best = null, bestPull = 0;
    if (bh) {
      const r = Math.max(this.position.distanceTo(bh.position), 1);
      best = { position: bh.position, mass: bh.mass, isBH: true, velocity: Vec3.zero() };
      bestPull = (C.G * bh.mass) / (r * r);
    }
    for (const b of bodies) {
      if (!b.mass) continue;
      const r = Math.max(this.position.distanceTo(b.position), 1);
      const pull = (C.G * b.mass) / (r * r);
      if (pull > bestPull) { bestPull = pull; best = { ...b, isBH: false }; }
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /*  Piloto automatico                                                  */
  /* ------------------------------------------------------------------ */

  engageAutopilot(target, standoff) {
    this.autopilot.active = true;
    this.autopilot.target = target;
    this.autopilot.standoff = standoff;
    this.autopilot.phase = 'align';
  }
  disengageAutopilot() {
    this.autopilot.active = false;
    this.autopilot.phase = 'idle';
    this.throttle = 0;
    this.thrustInput.set(0, 0, 0);
  }

  _autopilot(dt, ctx) {
    const ap = this.autopilot;
    const t = ap.target;
    if (!t) { this.disengageAutopilot(); return; }
    const targetPos = t.position ?? t;
    const toT = Vec3.sub(targetPos, this.position);
    const dist = toT.length();
    const dir = toT.clone().mul(1 / Math.max(dist, 1e-9));
    const remaining = dist - ap.standoff;

    // orienta a nave para o vetor de manobra
    const aMax = this.settings.get('ship.maxThrust');
    const vRad = this.velocity.dot(dir);
    // distancia necessaria para frear ate parar (relativistico aproximado)
    const brakeDist = (vRad > 0) ? (vRad * vRad) / (2 * aMax) : 0;

    let desired;
    if (remaining <= Math.max(ap.standoff * 0.02, 1) && Math.abs(vRad) < 50) {
      this.disengageAutopilot();
      return;
    }
    if (brakeDist >= remaining * 0.92 || remaining <= 0) {
      ap.phase = 'brake';
      desired = dir.clone().mul(-1);
    } else if (vRad >= ap.cruise) {
      ap.phase = 'coast';
      desired = dir.clone();
    } else {
      ap.phase = 'accel';
      desired = dir.clone();
    }

    // cancela a velocidade lateral junto
    const lateral = this.velocity.clone().sub(dir.clone().mul(vRad));
    if (lateral.length() > Math.max(1, Math.abs(vRad) * 0.02)) {
      desired.addScaled(lateral.normalized(), -0.6);
      desired.normalize();
    }

    this._pointTowards(desired, dt);
    const aligned = this.forward.dot(desired) > 0.985;
    this.throttle = (ap.phase === 'coast') ? 0 : (aligned ? 1 : 0);
    this.thrustInput.set(0, 0, this.throttle > 0 ? 1 : 0);
  }

  _pointTowards(dir, dt) {
    const f = this.forward;
    const axis = f.cross(dir);
    const s = axis.length();
    if (s < 1e-9) return;
    const ang = Math.atan2(s, clamp(f.dot(dir), -1, 1));
    const rate = Math.min(ang / Math.max(dt, 1e-3), this.settings.get('ship.rcsRate') * 2.5);
    const q = Quat.fromAxisAngle(axis.mul(1 / s), Math.min(ang, rate * dt));
    this.orientation.premul(q).normalize();
  }
}
