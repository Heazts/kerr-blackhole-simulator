/**
 * CameraController — camera cinematografica.
 *
 * A camera E o observador fisico: sua posicao e velocidade alimentam
 * diretamente a aberracao relativistica e o Doppler no shader. Por isso ela
 * nunca "trapaceia" (nada de suavizacao que teleporte o observador).
 *
 * Tres montagens:
 *   'cockpit' — colada na nave (padrao)
 *   'orbit'   — orbita um alvo, para observacao cientifica
 *   'free'    — voo livre desacoplado
 */

import { Vec3, Quat, clamp, rad } from '../core/MathUtils.js';
import { C } from '../core/Constants.js';

export class CameraController {
  constructor(settings) {
    this.settings = settings;
    this.position = Vec3.zero();
    this.orientation = Quat.identity();
    this.velocity = Vec3.zero();          // m/s — usada para aberracao/Doppler
    this.mount = 'cockpit';

    this.fov = rad(settings.get('render.fovDeg'));
    this.targetFov = this.fov;

    // camera em orbita
    this.orbitTarget = null;
    this.orbitDistance = 1e9;
    this.orbitYaw = 0;
    this.orbitPitch = 0.35;

    // suavizacao apenas ANGULAR (nao move o observador)
    this.smoothing = 0.0;
    this._prevFwd = new Vec3(0, 0, 1);
    this.angularSpeed = 0;                // rad/s (para motion blur)
    this.screenVel = [0, 0];
  }

  setFovDeg(d) { this.targetFov = rad(clamp(d, 10, 120)); }

  attachOrbit(target, distance) {
    this.mount = 'orbit';
    this.orbitTarget = target;
    this.orbitDistance = distance;
  }

  attachCockpit() { this.mount = 'cockpit'; this.orbitTarget = null; }

  orbitInput(dx, dy, wheel) {
    const s = this.settings.get('ship.mouseSens') * 0.0025;
    this.orbitYaw -= dx * s;
    this.orbitPitch = clamp(this.orbitPitch - dy * s, -1.53, 1.53);
    if (wheel) this.orbitDistance *= Math.pow(1.18, wheel);
  }

  update(dt, ship) {
    this.targetFov = rad(this.settings.get('render.fovDeg'));
    this.fov += (this.targetFov - this.fov) * Math.min(1, dt * 8);

    const prevFwd = this.orientation.forward();

    if (this.mount === 'orbit' && this.orbitTarget) {
      const t = this.orbitTarget.position ?? this.orbitTarget;
      const cp = Math.cos(this.orbitPitch);
      const dir = new Vec3(
        cp * Math.cos(this.orbitYaw),
        cp * Math.sin(this.orbitYaw),
        Math.sin(this.orbitPitch),
      );
      this.position.copy(t).addScaled(dir, this.orbitDistance);
      this.orientation.copy(Quat.lookAlong(dir.clone().neg(), new Vec3(0, 0, 1)));
      this.velocity.copy(this.orbitTarget.velocity ?? Vec3.zero());
    } else {
      this.position.copy(ship.position);
      this.orientation.copy(ship.orientation);
      this.velocity.copy(ship.velocity);
    }

    // velocidade angular aparente (para motion blur opcional)
    const f = this.orientation.forward();
    const dot = clamp(f.dot(prevFwd), -1, 1);
    const ang = Math.acos(dot);
    this.angularSpeed = dt > 0 ? ang / dt : 0;
    const cross = prevFwd.cross(f);
    const r = this.orientation.right(), u = this.orientation.up();
    this.screenVel = [-cross.dot(u) * 0.5, cross.dot(r) * 0.5];
  }

  /** Base ortonormal (direita, cima, frente) no referencial do mundo */
  basis() {
    return { right: this.orientation.right(), up: this.orientation.up(), forward: this.orientation.forward() };
  }

  /** beta = v/c no referencial do mundo */
  get beta() { return this.velocity.clone().mul(1 / C.c); }

  get tanHalfFov() { return Math.tan(this.fov * 0.5); }

  /** Angulo coberto por um pixel [rad] — usado para dimensionar as estrelas */
  pixelAngle(heightPx) { return this.fov / Math.max(heightPx, 1); }
}
