/**
 * GravitySystem — gravitacao para o regime de campo fraco / distancias grandes.
 *
 * Tres niveis de fidelidade, selecionaveis:
 *   'newton'  : Lei da gravitacao universal.                      [APROXIMACAO]
 *   '1pn'     : Newton + correcoes pos-newtonianas de 1a ordem
 *               (precessao do perielio) + termo gravitomagnetico
 *               de Lense-Thirring (arraste de referencial).        [APROXIMACAO]
 *   'gr'      : geodesica exata de Kerr — feita em KerrGeodesic.js
 *               e usada pelo SpaceshipController perto do buraco negro.
 *
 * A transicao 1pn -> gr acontece no raio `grRadius` definido pelo
 * SimulationManager (tipicamente 3000 r_g), onde as duas descricoes
 * concordam em melhor que 1e-4 relativo.
 */

import { C } from '../core/Constants.js';
import { Vec3 } from '../core/MathUtils.js';

export class GravitySystem {
  constructor() {
    this.mode = '1pn';
    this.softening = 1.0;   // metros, evita singularidade numerica
  }

  /**
   * Aceleracao gravitacional sobre um ponto de teste.
   * @param {Vec3} pos            posicao [m]
   * @param {Vec3} vel            velocidade [m/s] (usada so no modo 1pn)
   * @param {Array} bodies        objetos com {position: Vec3, mass, spinS?}
   * @param {object} skip         corpo a ignorar (o proprio)
   */
  accelerationAt(pos, vel, bodies, skip = null) {
    const acc = Vec3.zero();
    for (const b of bodies) {
      if (b === skip || !b.mass) continue;
      const d = Vec3.sub(b.position, pos);
      const r2 = d.lengthSq() + this.softening * this.softening;
      const r = Math.sqrt(r2);
      if (r < 1e-6) continue;
      const mu = C.G * b.mass;

      // ---- Newton ----
      const aN = mu / r2;
      acc.addScaled(d, aN / r);

      if (this.mode === 'newton') continue;

      // ---- 1PN (limite de um corpo das equacoes EIH, gauge harmonico) ----
      //  a_1PN = (mu/(r^2 c^2)) [ (4 mu/r - v^2) rhat + 4 (rhat.v) v ]
      //  Reproduz a precessao do perielio 6 pi mu / (a c^2 (1-e^2)).
      const rhat = d.clone().mul(1 / r);
      const v2 = vel.lengthSq();
      const rv = rhat.dot(vel);
      const pref = mu / (r2 * C.c2);
      acc.addScaled(rhat, pref * (4 * mu / r - v2));
      acc.addScaled(vel, pref * 4 * rv);

      // ---- Lense-Thirring (gravitomagnetismo) ----
      // B_g = (2G/(c r^3)) [3 (S.rhat) rhat - S] ;  a = -(1/c) v x B_g
      if (b.spinS && b.spinS.lengthSq() > 0) {
        const S = b.spinS;                       // momento angular [kg m^2/s]
        const Sr = S.dot(rhat);
        const Bg = rhat.clone().mul(3 * Sr).sub(S).mul((2 * C.G) / (C.c * r * r2));
        acc.addScaled(vel.cross(Bg), -1 / C.c);
      }
    }
    return acc;
  }

  /**
   * Potencial gravitacional newtoniano (para energia/velocidade de escape).
   */
  potentialAt(pos, bodies, skip = null) {
    let phi = 0;
    for (const b of bodies) {
      if (b === skip || !b.mass) continue;
      const r = pos.distanceTo(b.position) + this.softening;
      phi -= (C.G * b.mass) / r;
    }
    return phi;
  }

  /**
   * Aceleracao de mare sobre um corpo extenso de tamanho dL,
   * produzida por um corpo de massa M a distancia r:
   *   Delta a = 2 G M dL / r^3
   */
  static tidalAcceleration(M, r, dL = 1) {
    return (2 * C.G * M * dL) / r ** 3;
  }

  /**
   * Limite de Roche (corpo fluido, sem coesao):
   *   d = 2.44 R_M (rho_M / rho_m)^{1/3}
   */
  static rocheLimit(primaryRadius, primaryDensity, satelliteDensity) {
    return 2.44 * primaryRadius * Math.cbrt(primaryDensity / satelliteDensity);
  }

  /** Raio da esfera de Hill (dominio gravitacional de um satelite) */
  static hillRadius(a, e, m, M) {
    return a * (1 - e) * Math.cbrt(m / (3 * M));
  }
}

/**
 * Integrador simpletico de Verlet com velocidade — conserva energia bem
 * em orbitas de longa duracao (nao ha deriva secular como no Euler).
 * Usado para os corpos do sistema estelar.
 */
export class VerletIntegrator {
  /**
   * @param {Array} bodies  objetos com {position, velocity, mass, _acc}
   */
  step(bodies, dt, gravity, extraBodies = []) {
    const all = bodies.concat(extraBodies);

    for (const b of bodies) {
      if (b.fixed) continue;
      if (!b._acc) b._acc = gravity.accelerationAt(b.position, b.velocity, all, b);
      b.position.addScaled(b.velocity, dt).addScaled(b._acc, 0.5 * dt * dt);
    }
    for (const b of bodies) {
      if (b.fixed) continue;
      const aNew = gravity.accelerationAt(b.position, b.velocity, all, b);
      b.velocity.addScaled(b._acc.clone().add(aNew), 0.5 * dt);
      b._acc = aNew;
    }
  }
}
