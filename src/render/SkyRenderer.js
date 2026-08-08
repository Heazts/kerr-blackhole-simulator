/**
 * SkyRenderer — constroi a esfera celeste numa textura equirretangular HDR.
 *
 * Executado uma vez na inicializacao (e novamente se o usuario mudar o perfil
 * visual). Depois disso o custo por quadro e uma unica amostragem de textura.
 *
 * Passo 1: fundo continuo (Via Lactea, poeira, nebulosas, galaxias)
 * Passo 2: estrelas de catalogo + campo procedural, como quads instanciados
 *          com blend aditivo
 */

import { Program, RenderTarget, FullscreenQuad } from './GLUtils.js';
import { COMMON_GLSL } from './shaders/common.glsl.js';
import { SKY_BG_FS, SKY_STARS_VS, SKY_STARS_FS } from './shaders/sky.glsl.js';
import { FS_QUAD_VS } from './shaders/post.glsl.js';
import { equatorialToGalacticMatrix, generateStarField, packCatalog } from '../universe/StarCatalog.js';

export class SkyRenderer {
  constructor(gl, caps) {
    this.gl = gl;
    this.caps = caps;
    this.quad = new FullscreenQuad(gl);
    // float64 na CPU -> float32 so para a GPU
    this.galMat = new Float32Array(equatorialToGalacticMatrix());

    this.maxTex = Math.min(caps.maxTextureSize, 8192);
    this.width = 0; this.height = 0;
    this.starTarget = 18000;

    this.bgProgram = new Program(gl, FS_QUAD_VS, inject(SKY_BG_FS), 'sky-bg');
    this.starProgram = new Program(gl, SKY_STARS_VS, inject(SKY_STARS_FS), 'sky-stars');

    this.setResolution(4096, 18000);
    this.built = false;
  }

  /**
   * Redimensiona a esfera celeste. Reconstroi a textura e o campo estelar,
   * entao so vale a pena chamar quando o preset de qualidade muda.
   */
  setResolution(width, starCount) {
    const w = Math.max(1024, Math.min(width, this.maxTex));
    if (w === this.width && starCount === this.starTarget) return false;
    const gl = this.gl;
    this.width = w;
    this.height = w / 2;
    this.starTarget = starCount;

    this.target?.dispose();
    this.target = new RenderTarget(gl, this.width, this.height, {
      internalFormat: gl.RGBA16F,
      type: gl.HALF_FLOAT,
      filter: gl.LINEAR,
      wrapS: gl.REPEAT,
      wrap: gl.CLAMP_TO_EDGE,
    });
    this._disposeStarBuffers();
    this._buildStarBuffers();
    this.built = false;
    return true;
  }

  _disposeStarBuffers() {
    const gl = this.gl;
    if (!this.vao) return;
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.cornerBuf);
    gl.deleteBuffer(this.dirBuf);
    gl.deleteBuffer(this.magBuf);
    this.vao = null;
  }

  _buildStarBuffers() {
    const gl = this.gl;
    const catalog = packCatalog();
    // densidade plausivel ate magnitude 9, sem virar ruido
    const field = generateStarField(this.starTarget);

    const total = catalog.count + field.count;
    const dirs = new Float32Array(total * 3);
    const magbv = new Float32Array(total * 2);
    dirs.set(catalog.dirs, 0);
    dirs.set(field.dirs, catalog.count * 3);
    magbv.set(catalog.magbv, 0);
    magbv.set(field.magbv, catalog.count * 2);

    this.starCount = total;
    this.catalogCount = catalog.count;

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    // quad unitario (dois triangulos) reutilizado por todas as instancias
    const corners = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    this.cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.dirBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dirBuf);
    gl.bufferData(gl.ARRAY_BUFFER, dirs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    this.magBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.magBuf);
    gl.bufferData(gl.ARRAY_BUFFER, magbv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
  }

  /**
   * (Re)constroi a textura do ceu.
   * @param {object} o  { milkyWay, nebula, galaxies, dust, starSize, magLimit, seed }
   */
  build(o = {}) {
    const gl = this.gl;
    const opts = {
      milkyWay: 1.0, nebula: 1.0, galaxies: 1.0, dust: 1.0,
      starSize: 1.35, magLimit: 6.4, seed: 3.17, ...o,
    };

    this.target.bind();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    this.bgProgram.use()
      .v2('uSize', this.width, this.height)
      .mat3('uGalMat', this.galMat)
      .f('uSeed', opts.seed)
      .f('uMilkyWay', opts.milkyWay)
      .f('uNebula', opts.nebula)
      .f('uGalaxies', opts.galaxies)
      .f('uDustAmount', opts.dust);
    this.quad.draw();

    // estrelas com blend aditivo
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.starProgram.use()
      .v2('uSize', this.width, this.height)
      .f('uPixelScale', 1)
      .f('uMagLimit', opts.magLimit)
      .f('uStarSize', opts.starSize);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.starCount);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.built = true;
    return this;
  }

  get texture() { return this.target.texture; }

  dispose() {
    this.target.dispose();
    this.bgProgram.dispose();
    this.starProgram.dispose();
    this.quad.dispose();
    this._disposeStarBuffers();
  }
}

function inject(src) {
  return src.replace('__COMMON__', COMMON_GLSL);
}
