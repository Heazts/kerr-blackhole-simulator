/**
 * FloatingOriginSystem — precisao numerica em escalas astronomicas.
 *
 * O PROBLEMA: um float32 tem ~7 digitos significativos. A 1 ano-luz
 * (9,46e15 m) a resolucao de um float32 e de ~1e9 m — mil vezes maior que
 * a Terra. Enviar coordenadas absolutas para a GPU produziria tremor
 * (jitter) grosseiro.
 *
 * A SOLUCAO adotada tem tres camadas:
 *   1. Toda a fisica roda em Number do JS (float64, ~16 digitos) em metros
 *      absolutos.
 *   2. A camera e sempre a ORIGEM do referencial enviado a GPU: mandamos
 *      apenas (corpo - camera). O erro relativo passa a depender so da
 *      distancia ate a camera, nao da distancia ate a origem do universo.
 *   3. Cada dominio usa sua propria unidade:
 *        - dominio do buraco negro: r_g (raio gravitacional)
 *        - dominio dos corpos: unidade adaptativa, escolhida por quadro,
 *          proporcional a distancia do corpo mais proximo.
 *
 * Com isso, uma nave a 3 metros de um casco e um buraco negro a 8 kpc
 * coexistem no mesmo quadro sem perda visivel de precisao.
 */

import { Vec3, clamp } from './MathUtils.js';
import { C } from './Constants.js';

export class FloatingOriginSystem {
  constructor() {
    /** Origem do referencial de renderizacao (segue a camera) */
    this.origin = Vec3.zero();
    /** Unidade adaptativa do dominio de corpos [m por unidade] */
    this.bodyUnit = C.AU;
    /** Estatisticas para o HUD */
    this.stats = { bodyUnit: this.bodyUnit, precision: 0, rebases: 0 };
    this._lastRebase = Vec3.zero();
    this.rebaseThreshold = 1e9;   // metros
  }

  /** Chamado a cada quadro com a posicao absoluta da camera */
  update(cameraPos, bodies) {
    this.origin.copy(cameraPos);
    if (this.origin.distanceTo(this._lastRebase) > this.rebaseThreshold) {
      this._lastRebase.copy(this.origin);
      this.stats.rebases++;
    }

    // escolhe a unidade a partir do corpo mais proximo: queremos que a
    // superficie do corpo mais proximo caia em ~1e6 unidades, o que deixa
    // ~0,1 unidade de resolucao em float32.
    let nearest = Infinity;
    for (const b of bodies) {
      const d = Math.max(cameraPos.distanceTo(b.position) - b.radius, b.radius * 0.02);
      if (d < nearest) nearest = d;
    }
    if (!isFinite(nearest)) nearest = C.AU;
    this.bodyUnit = clamp(nearest / 3e5, 1e-2, 1e14);
    this.stats.bodyUnit = this.bodyUnit;
    this.stats.precision = this.bodyUnit * 1.2e-7 * 3e5;  // erro tipico em metros
    return this;
  }

  /** metros absolutos -> unidades de corpo, relativas a camera */
  toBodyUnits(absolutePos, out = new Vec3()) {
    const k = 1 / this.bodyUnit;
    out.x = (absolutePos.x - this.origin.x) * k;
    out.y = (absolutePos.y - this.origin.y) * k;
    out.z = (absolutePos.z - this.origin.z) * k;
    return out;
  }

  /** metros (escalar) -> unidades de corpo */
  scalarToBodyUnits(meters) { return meters / this.bodyUnit; }

  /** unidades de corpo -> metros absolutos */
  toAbsolute(bodyUnitsPos, out = new Vec3()) {
    out.x = bodyUnitsPos.x * this.bodyUnit + this.origin.x;
    out.y = bodyUnitsPos.y * this.bodyUnit + this.origin.y;
    out.z = bodyUnitsPos.z * this.bodyUnit + this.origin.z;
    return out;
  }
}
