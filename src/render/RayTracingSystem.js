/**
 * RayTracingSystem — passo principal: um triangulo de tela cheia onde cada
 * pixel resolve uma geodesica nula de Kerr.
 *
 * Responsabilidades:
 *   - montar o programa (common + sky sharp + kerr + bodies + main)
 *   - traduzir o estado fisico (SI, float64) para uniforms (float32, relativos)
 *   - escolher as unidades de cada dominio (r_g para o buraco negro,
 *     unidade adaptativa para os corpos) — ver FloatingOriginSystem
 */

import { Program, RenderTarget, FullscreenQuad } from './GLUtils.js';
import { COMMON_GLSL } from './shaders/common.glsl.js';
import { SKY_SHARP_GLSL } from './shaders/sky.glsl.js';
import { KERR_GLSL } from './shaders/kerr.glsl.js';
import { BODIES_GLSL } from './shaders/bodies.glsl.js';
import { MAIN_FS } from './shaders/main.glsl.js';
import { FS_QUAD_VS } from './shaders/post.glsl.js';
import { Vec3, mat3FromBasis, mat3Transpose } from '../core/MathUtils.js';
import { C } from '../core/Constants.js';
import { equatorialToGalacticMatrix } from '../universe/StarCatalog.js';
import { cameraObserverFrame } from '../physics/ObserverFrame.js';
import { DISK_MODELS, diskBandCompatibility, novikovThorneProfile } from '../physics/AccretionModels.js';

export const MAX_BODIES = 20;

export class RayTracingSystem {
  constructor(gl, caps) {
    this.gl = gl;
    this.caps = caps;
    this.quad = new FullscreenQuad(gl);
    // float64 na CPU -> float32 so para a GPU
    this.galMat = new Float32Array(equatorialToGalacticMatrix());

    const fs = MAIN_FS
      .replace('__COMMON__', COMMON_GLSL)
      .replace('__SKY_SHARP__', SKY_SHARP_GLSL)
      .replace('__KERR__', KERR_GLSL)
      .replace('__BODIES__', BODIES_GLSL);

    this.program = new Program(gl, FS_QUAD_VS, fs, 'raytracer');

    this.target = new RenderTarget(gl, 1, 1, {
      internalFormat: gl.RGBA16F,
      type: gl.HALF_FLOAT,
      filter: gl.LINEAR,
      mipmap: true,
    });

    this._tmp = new Vec3();
    this.lastBodies = [];
    this._ntKey = '';
    this._ntProfile = null;
  }

  resize(w, h) { this.target.resize(w, h); }

  /**
   * @param {object} s     estado consolidado da simulacao
   * @param {object} tile  {x, y, fullW, fullH} para renderizacao em ladrilhos
   *                       (exportacao em alta resolucao). null = quadro inteiro.
   * @param {number} pixelAngleOverride  radianos por pixel a forcar. Usado pelo
   *   passe de medicao de exposicao da exportacao: ele roda em baixa resolucao,
   *   mas precisa "enxergar" estrelas do tamanho que elas terao na imagem
   *   final, senao mede uma cena mais brilhante do que a que sera gerada.
   */
  render(s, tile = null, pixelAngleOverride = 0) {
    const gl = this.gl;
    const p = this.program;
    const { camera, blackHole: bh, settings, fo, universe, skyTexture, perf, time } = s;

    this.target.bind();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    p.use();

    // W/H sao sempre a resolucao do QUADRO COMPLETO: e ela que define a
    // geometria dos raios. O alvo pode ser menor (um ladrilho).
    const W = tile ? tile.fullW : this.target.width;
    const H = tile ? tile.fullH : this.target.height;
    const pixelAngle = pixelAngleOverride > 0 ? pixelAngleOverride : camera.fov / Math.max(H, 1);

    p.v2('uResolution', W, H)
      .v2('uTileOffset', tile ? tile.x : 0, tile ? tile.y : 0)
      .f('uTime', time.wall)
      .f('uFrame', time.frame % 4096)
      .int('uTemporalJitter', settings.profile === 'realistic' || tile ? 0 : 1)
      .f('uAspect', W / H)
      .f('uTanHalfFov', camera.tanHalfFov);

    const b = camera.basis();
    p.vec3('uCamRight', b.right).vec3('uCamUp', b.up).vec3('uCamFwd', b.forward);

    // ---- observador ----
    const observer = cameraObserverFrame(camera, bh);
    const beta = observer.beta;
    const zamoToWorld = mat3FromBasis(observer.basis.er, observer.basis.eh, observer.basis.ep);
    const strength = settings.get('relativity.strength');
    p.v3('uBetaZamo', beta[0] * strength, beta[1] * strength, beta[2] * strength)
      .mat3('uZamoToWorld', zamoToWorld)
      .int('uAberrationOn', settings.get('relativity.aberration') ? 1 : 0)
      .int('uCamDopplerOn', settings.get('relativity.doppler') ? 1 : 0);

    // ---- buraco negro ----
    const rel = Vec3.sub(bh.position, camera.position);     // camera -> BN (m)
    const distM = rel.length();
    const distRg = distM / bh.rg;
    const active = bh.mass > 0 && distRg < 5e6 && settings.get('relativity.lensing') !== null;
    p.int('uBHActive', active ? 1 : 0);

    if (active) {
      // camera no referencial do BN, em r_g
      const inv = bh.orientation.conjugate();
      const camRel = rel.clone().neg().applyQuat(inv).mul(1 / bh.rg);
      p.v3('uCamPosRg', camRel.x, camRel.y, camRel.z);

      const q = bh.orientation;
      const m = mat3FromBasis(
        new Vec3(1, 0, 0).applyQuat(q),
        new Vec3(0, 1, 0).applyQuat(q),
        new Vec3(0, 0, 1).applyQuat(q),
      );
      p.mat3('uBHtoWorld', m).mat3('uWorldToBH', mat3Transpose(m));

      p.f('uRgInUnits', fo.scalarToBodyUnits(bh.rg));
      this._tmp.copy(rel).mul(1 / fo.bodyUnit);
      p.v3('uBHPosUnits', this._tmp.x, this._tmp.y, this._tmp.z);

      p.f('uSpin', bh.spin)
        .f('uRHorizon', bh.rHorizon)
        .f('uPhotonR', bh.rPhotonPro)
        .f('uIscoR', bh.rIsco)
        .f('uErgoR', bh.rErgoEq);

      // Esfera de integracao numerica: fora dela o raio viaja em linha reta
      // (com deflexao analitica 4M/b). NAO deve crescer com a distancia da
      // camera — se crescesse, observar de longe integraria a geodesica em
      // regiao vazia e derrubaria o desempenho sem ganho nenhum.
      const rInt = settings.get('render.integrateR');
      p.f('uRIntegrate', rInt)
        .f('uREscape', Math.max(rInt * 3.2, 3000))
        .int('uMaxSteps', Math.round(perf.maxSteps))
        .f('uStepScale', perf.stepScale)
        .int('uLensingMode', settings.get('relativity.lensing') ? 1 : 0);

      // ---- disco ----
      const diskOn = settings.get('disk.enabled') && bh.diskEnabled;
      const rin = bh.rDiskIn;
      const model = settings.get('disk.model') ?? bh.diskModel ?? 'nt';
      const band = settings.get('disk.band');
      const compat = diskBandCompatibility(model, band, settings.get('disk.instrument'));
      const effectiveBand = compat.compatible ? band : 'bolometric';
      const nt = this._getNtProfile(bh, rin);
      // normalizacao do perfil radial: max de f(x) = x^3 (1 - sqrt(x)) em r = (49/36) rin
      const xm = 36 / 49;
      const fmax = xm * xm * xm * (1 - Math.sqrt(xm));
      p.int('uDiskOn', diskOn ? 1 : 0)
        .int('uDiskModel', DISK_MODELS[model]?.code ?? DISK_MODELS.nt.code)
        .int('uDiskBand', { bolometric: 0, radio: 1, optical: 2, xray: 3, eht230: 4 }[effectiveBand] ?? 0)
        .f('uDiskIn', rin)
        .f('uDiskOut', bh.rDiskOut)
        .f('uDiskH', bh.diskThickness)
        .f('uDiskDensity', bh.diskDensity)
        .f('uDiskTpeak', Math.max(bh.diskPeakT, 1))
        .f('uDiskFnorm', 1 / Math.max(fmax, 1e-9))
        .fa('uNtFlux[0]', nt.normalized)
        .f('uNtLogMin', nt.logMin)
        .f('uNtLogMax', nt.logMax)
        .f('uDiskTurb', bh.turbulence)
        .f('uDiskEmisSlope', bh.emisSlope)
        .f('uDiskTime', this._diskPhase(bh, s))
        .int('uDiskPrograde', bh.prograde ? 1 : 0)
        // Escala do disco na mesma unidade radiometrica das estrelas
        // (ver STAR_SCALE em sky.glsl.js). Um disco de acrecao real ofusca
        // qualquer estrela do ceu por muitas ordens de grandeza; aqui a razao
        // e comprimida para ~5 ordens, o suficiente para que a auto-exposicao
        // meça o disco quando ele esta em quadro.
        // NOTA: o brilho e normalizado pelo PICO do proprio disco, entao todos
        // os presets renderizam com brilho parecido. A COR (temperatura) e que
        // e fisica. A luminosidade absoluta aparece no painel cientifico.
        .f('uDiskBrightness', settings.get('render.diskBrightness') * 400.0)
        .int('uColorMode', settings.get('render.colorMode'));

      p.int('uJetsOn', bh.jetsEnabled ? 1 : 0)
        .f('uJetPower', bh.jetPower)
        .f('uJetOpening', bh.jetOpening)
        .f('uJetLength', bh.jetLength);

      p.int('uDopplerOn', settings.get('relativity.doppler') ? 1 : 0)
        .int('uBeamingOn', settings.get('relativity.beaming') ? 1 : 0)
        .int('uRedshiftOn', settings.get('relativity.redshift') ? 1 : 0);
    } else {
      p.f('uSpin', 0).f('uRHorizon', 1).f('uRIntegrate', 1).f('uREscape', 2)
        .int('uMaxSteps', 1).f('uStepScale', 1).int('uLensingMode', 0)
        .int('uDiskOn', 0).int('uJetsOn', 0);
    }

    p.int('uMarkers', settings.get('render.markers') ? 1 : 0);

    // ---- corpos ----
    const packed = universe.packForGPU(camera.position, fo, MAX_BODIES, pixelAngle);
    this.lastBodies = packed.list;
    p.int('uBodyCount', packed.count)
      .v4a('uBodyPos', packed.pos)
      .v4a('uBodyA', packed.A)
      .v4a('uBodyB', packed.B)
      .v4a('uBodyC', packed.C)
      .f('uAUinUnits', fo.scalarToBodyUnits(C.AU))
      .f('uBodyLightGain', 1.0);

    // ---- ceu ----
    p.tex('uSkyTex', 0, skyTexture)
      .f('uSkyBoost', settings.get('render.skyBoost'))
      .f('uSkyRotation', 0)
      .f('uSharpStars', 1.0)
      .f('uStarDensity', settings.get('render.starDensity'))
      .mat3('uGalMatF', this.galMat)
      .f('uPixelAngle', pixelAngle);

    this.quad.draw();

    /* Mipmaps servem apenas a medicao de exposicao, que na exportacao vem de
       um passe de quadro inteiro em baixa resolucao — nao vale gera-los por
       ladrilho.
       MAS: deixar o filtro em LINEAR_MIPMAP_LINEAR sem mipmaps alocados torna
       a textura INCOMPLETA, e amostra-la devolve preto sem emitir erro nenhum.
       Foi exatamente esse o bug que fazia toda imagem exportada sair preta,
       sobrando so o bloom do passe de preview (uma bolha borrada sem detalhe). */
    if (tile) {
      this.target.setMinFilter(gl.LINEAR);
    } else {
      this.target.generateMipmap();
      this.target.setMinFilter(gl.LINEAR_MIPMAP_LINEAR);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Fase de rotacao do disco.
   * O ruido e amostrado no referencial co-rotante phi - Omega(r) t, com t em
   * unidades geometricas (r_g/c) — e por isso que a rotacao diferencial
   * aparece com a razao correta entre as bordas interna e externa.
   */
  _diskPhase(bh, s) {
    const tGeo = (s.universe.time * C.c) / bh.rg;
    // limita a fase para nao perder precisao em float32 apos horas de simulacao
    return tGeo % 1e6;
  }

  _getNtProfile(bh, rin) {
    const key = `${bh.spin.toFixed(6)}:${bh.prograde ? 1 : 0}:${rin.toFixed(6)}:${bh.rDiskOut.toFixed(4)}`;
    if (key !== this._ntKey) {
      this._ntKey = key;
      this._ntProfile = novikovThorneProfile(bh.spin, bh.prograde, rin, bh.rDiskOut, 64);
    }
    return this._ntProfile;
  }

  get texture() { return this.target.texture; }

  dispose() {
    this.program.dispose();
    this.target.dispose();
    this.quad.dispose();
  }
}
