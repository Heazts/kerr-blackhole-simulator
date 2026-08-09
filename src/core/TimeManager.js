/**
 * TimeManager — mantem TRES relogios distintos e nunca os confunde:
 *
 *   1. wall        : tempo real do usuario (para animar interface)
 *   2. coordinate  : tempo t das coordenadas de Boyer-Lindquist, que coincide
 *                    com o tempo proprio de um observador estatico no infinito
 *   3. proper      : tempo proprio tau do observador/nave
 *
 * A razao dtau/dt e calculada a cada passo pelo RelativitySystem/geodesica e
 * alimentada aqui. E ela que produz o efeito de "1 hora aqui = 7 anos la".
 *
 * A escala de tempo do usuario multiplica o tempo de COORDENADA (e o unico
 * jeito consistente de acelerar a simulacao sem quebrar a fisica local).
 */

export class TimeManager {
  constructor() {
    this.wall = 0;
    this.coordinate = 0;
    this.proper = 0;
    this.scale = 1;
    this.paused = false;
    this.dtWall = 0;
    this.dtCoord = 0;
    this.dtProper = 0;
    this.requestedDtCoord = 0;
    this.stepLimited = false;
    this.dilation = 1;          // dtau/dt corrente
    this.maxStep = 1 / 20;      // segundos de parede por quadro (evita saltos)
    this._last = 0;
    this.frame = 0;
  }

  /** @returns {number} dt de coordenada deste quadro [s] */
  tick(nowMs) {
    if (!this._last) this._last = nowMs;
    let dt = (nowMs - this._last) / 1000;
    this._last = nowMs;
    dt = Math.min(Math.max(dt, 0), this.maxStep);
    this.dtWall = dt;
    this.wall += dt;
    this.frame++;

    if (this.paused) {
      this.dtCoord = 0; this.dtProper = 0; this.requestedDtCoord = 0;
      this.stepLimited = false;
      return 0;
    }

    this.dtCoord = dt * this.scale;
    this.requestedDtCoord = this.dtCoord;
    this.stepLimited = false;
    this.coordinate += this.dtCoord;
    this.dtProper = this.dtCoord * this.dilation;
    this.proper += this.dtProper;
    return this.dtCoord;
  }

  /**
   * Limita o avanço efetivo depois de conhecida a escala dinâmica local.
   * O excedente não é fingido como integrado: relógios e diagnóstico refletem
   * somente o intervalo que a física realmente conseguiu resolver.
   */
  limitCoordinateStep(maxDt) {
    if (!Number.isFinite(maxDt) || maxDt <= 0 || this.dtCoord <= maxDt) return this.dtCoord;
    const excess = this.dtCoord - maxDt;
    this.dtCoord = maxDt;
    this.dtProper = maxDt * this.dilation;
    this.coordinate -= excess;
    this.proper -= excess * this.dilation;
    this.stepLimited = true;
    return this.dtCoord;
  }

  setDilation(d) {
    this.dilation = Number.isFinite(d) && d > 0 ? Math.min(d, 1) : this.dilation;
  }

  /** Diferenca acumulada entre o observador distante e o local */
  get lag() { return this.coordinate - this.proper; }

  reset() {
    this.coordinate = 0; this.proper = 0; this.dilation = 1;
    this.requestedDtCoord = 0; this.stepLimited = false;
  }

  setScaleLog10(x) { this.scale = Math.pow(10, x); }
  get scaleLog10() { return Math.log10(this.scale); }

  label() {
    const s = this.scale;
    if (s === 1) return 'tempo real';
    if (s < 1) return `1/${(1 / s).toPrecision(3)}×`;
    if (s >= 1e6) return `${s.toExponential(2)}×`;
    return `${s.toPrecision(4)}×`;
  }
}
