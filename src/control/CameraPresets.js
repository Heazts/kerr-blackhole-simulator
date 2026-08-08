/**
 * Enquadramentos de camera.
 *
 * Todos posicionam o observador em unidades de r_g, entao funcionam
 * identicamente para um buraco negro de 10 massas solares e para um de
 * 10 bilhoes — que e o ponto de usar unidades geometricas.
 *
 * O observador e sempre colocado em queda livre ou em orbita circular real
 * (nada de camera "flutuando" onde a fisica nao permite), exceto quando o
 * preset declara `hover`, caso em que o painel mostra a aceleracao propria
 * necessaria para se manter ali.
 */

import { Vec3, Quat, clamp } from '../core/MathUtils.js';

export const CAMERA_PRESETS = {
  iconic: {
    label: 'Icônico',
    note: 'Quase no plano do disco. O lado de tras aparece curvado por cima e '
        + 'por baixo da sombra, e a assimetria Doppler fica maxima.',
    distanceRg: 40, inclinationDeg: 9, fovDeg: 52, offset: 0.0,
  },
  polar: {
    label: 'Polar',
    note: 'Olhando ao longo do eixo de rotacao. O disco aparece inteiro e o '
        + 'anel de fotons fica bem definido.',
    distanceRg: 34, inclinationDeg: 82, fovDeg: 48, offset: 0.0,
  },
  grazing: {
    label: 'Rasante',
    note: 'Logo acima da esfera de fotons. A curvatura extrema domina: o ceu '
        + 'inteiro se comprime num anel.',
    distanceRg: 9, inclinationDeg: 4, fovDeg: 78, offset: 0.0,
  },
  wide: {
    label: 'Panoramico',
    note: 'Longe o bastante para o buraco negro virar um detalhe no campo '
        + 'estelar lenteado.',
    distanceRg: 160, inclinationDeg: 22, fovDeg: 62, offset: 0.0,
  },
  thirds: {
    label: 'Regra dos tercos',
    note: 'Composicao cinematografica: o buraco negro sai do centro e o disco '
        + 'atravessa o quadro na diagonal.',
    distanceRg: 46, inclinationDeg: 12, fovDeg: 58, offset: 0.30,
  },
  edgeOn: {
    label: 'Perfil exato',
    note: 'Exatamente no plano do disco: a linha do disco corta a sombra ao meio.',
    distanceRg: 38, inclinationDeg: 0.5, fovDeg: 50, offset: 0.0,
  },
};

export const CAMERA_PRESET_ORDER =
  ['iconic', 'thirds', 'polar', 'grazing', 'edgeOn', 'wide'];

/**
 * Aplica um enquadramento.
 *
 * @param {object} sim
 * @param {string} id
 * @param {number} aspect  largura/altura do quadro de saida (para compor)
 */
export function applyCameraPreset(sim, id, aspect = 16 / 9) {
  const p = CAMERA_PRESETS[id];
  if (!p) return null;

  const bh = sim.blackHole;
  const inc = (p.inclinationDeg * Math.PI) / 180;

  // Distancia: garante que o disco caiba no quadro. O disco tem raio
  // rDiskOut; queremos que ele ocupe ~70% da meia-altura visivel.
  const halfFov = (p.fovDeg * Math.PI) / 360;
  const needed = (bh.rDiskOut * 1.15) / Math.tan(halfFov);
  const dRg = Math.max(p.distanceRg, Math.min(needed, p.distanceRg * 3));
  const d = dRg * bh.rg;

  // posicao no referencial do buraco negro, depois rotacionada para o mundo
  const az = 0.9;
  const pos = new Vec3(
    d * Math.cos(inc) * Math.cos(az),
    d * Math.cos(inc) * Math.sin(az),
    d * Math.sin(inc),
  ).applyQuat(bh.orientation);

  sim.ship.position.copy(pos);
  sim.ship.regime = 'newton';
  sim.ship.geo = null;
  sim.ship.disengageAutopilot();

  // orbita circular real quando existe nesse raio; senao, repouso
  if (dRg > bh.rIsco * 1.25) sim.ship.insertCircularOrbit(bh, sim.universe.bodies);
  else sim.ship.velocity.set(0, 0, 0);

  // aponta para o buraco negro, com o eixo de spin como referencia de rolagem
  const look = Vec3.sub(bh.position, pos).normalize();
  sim.ship.orientation.copy(Quat.lookAlong(look, bh.spinAxis));

  /* Composicao fora do centro: gira a camera em torno do proprio eixo
     vertical para empurrar o buraco negro para um ponto de terco. O angulo
     sai do FOV horizontal, entao o resultado e o mesmo em 16:9 e em 32:9. */
  if (p.offset !== 0) {
    const tanH = Math.tan(halfFov) * aspect;
    const yaw = Math.atan(tanH * clamp(p.offset, -0.45, 0.45));
    sim.ship.orientation.mul(Quat.fromAxisAngle(new Vec3(0, 1, 0), yaw));
    const pitch = Math.atan(Math.tan(halfFov) * 0.12);
    sim.ship.orientation.mul(Quat.fromAxisAngle(new Vec3(1, 0, 0), -pitch));
  }
  sim.ship.orientation.normalize();

  sim.settings.set('render.fovDeg', p.fovDeg);
  sim.camera.attachCockpit();
  sim.camera.fov = (p.fovDeg * Math.PI) / 180;
  sim.camera.update(0, sim.ship);
  return p;
}
