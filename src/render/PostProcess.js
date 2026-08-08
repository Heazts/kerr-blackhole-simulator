/**
 * PostProcess — cadeia HDR -> tela.
 *
 *   prefiltro (limiar) -> piramide de desfoque -> composicao
 *   + exposicao automatica com adaptacao temporal em espaco logaritmico
 *
 * O bloom soma energia; nunca levanta o preto. O espaco continua escuro.
 */

import { Program, RenderTarget, FullscreenQuad } from './GLUtils.js';
import {
  FS_QUAD_VS, BLOOM_PREFILTER_FS, BLUR_FS, BLOOM_UP_FS, COMPOSITE_FS, ADAPT_FS,
} from './shaders/post.glsl.js';

const LEVELS = 5;

export class PostProcess {
  constructor(gl) {
    this.gl = gl;
    this.quad = new FullscreenQuad(gl);

    this.prefilter = new Program(gl, FS_QUAD_VS, BLOOM_PREFILTER_FS, 'bloom-prefilter');
    this.blur = new Program(gl, FS_QUAD_VS, BLUR_FS, 'blur');
    this.up = new Program(gl, FS_QUAD_VS, BLOOM_UP_FS, 'bloom-up');
    this.composite = new Program(gl, FS_QUAD_VS, COMPOSITE_FS, 'composite');
    this.adaptProg = new Program(gl, FS_QUAD_VS, ADAPT_FS, 'adapt');

    const opt = { internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, filter: gl.LINEAR };
    this.chainA = [];
    this.chainB = [];
    for (let i = 0; i < LEVELS; i++) {
      this.chainA.push(new RenderTarget(gl, 1, 1, opt));
      this.chainB.push(new RenderTarget(gl, 1, 1, opt));
    }
    this.adapt = [
      new RenderTarget(gl, 1, 1, { internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, filter: gl.NEAREST }),
      new RenderTarget(gl, 1, 1, { internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, filter: gl.NEAREST }),
    ];
    this.adaptIdx = 0;
    this.width = 1; this.height = 1;
    // A adaptacao comeca "sem memoria": o primeiro quadro adota a luminancia
    // medida de uma vez, em vez de convergir a partir de zero (o que produziria
    // um estouro de brilho de varios segundos ao carregar uma cena).
    this.adaptPrimed = false;
  }

  /** Forca o proximo quadro a redefinir a exposicao automatica do zero. */
  resetAdaptation() { this.adaptPrimed = false; }

  resize(w, h) {
    const gl = this.gl;
    this.width = w; this.height = h;
    for (let i = 0; i < LEVELS; i++) {
      this.chainA[i].resize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
      this.chainB[i].resize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)));
    }
    // limpa para nao compor lixo no primeiro quadro
    gl.clearColor(0, 0, 0, 1);
    for (const t of [...this.chainA, ...this.chainB, ...this.adapt]) {
      t.bind();
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.adaptPrimed = false;
  }

  /** Textura de bloom corrente (usada pela exportacao em ladrilhos) */
  get bloomTexture() { return this.chainA[0].texture; }
  get adaptTexture() { return this.adapt[this.adaptIdx].texture; }

  /**
   * Composicao de um LADRILHO da imagem, usando um bloom e uma exposicao ja
   * calculados a partir de um passe de quadro inteiro. E o que permite
   * exportar em 8K sem costura: o bloom e um filtro largo, entao calcula-lo
   * uma vez em baixa resolucao e amostra-lo por ladrilho e correto.
   */
  compositeTile(hdrTex, o, dstFbo, tileW, tileH, frameUv) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, tileW, tileH);
    this.composite.use()
      .tex('uHdr', 0, hdrTex)
      .tex('uBloom', 1, this.bloomTexture)
      .tex('uAdapt', 2, this.adaptTexture)
      .f('uExposure', o.exposure)
      .int('uAutoExposure', o.autoExposure ? 1 : 0)
      .f('uAutoKey', o.autoKey)
      .f('uMaxExposure', o.maxExposure)
      .f('uBloomStrength', o.bloom)
      .f('uVignette', o.vignette)
      .f('uContrast', o.contrast)
      .f('uSaturation', o.saturation)
      .int('uTonemap', o.tonemap)
      .f('uMotionBlur', 0)                 // sem motion blur em imagem parada
      .v2('uMotionVec', 0, 0)
      .v2('uResolution', o.frameW, o.frameH)
      .f('uFrame', 0)
      .v2('uFrameUvScale', frameUv.sx, frameUv.sy)
      .v2('uFrameUvOffset', frameUv.ox, frameUv.oy);
    this.quad.draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * @param {WebGLTexture} hdrTex  textura HDR com mipmaps gerados
   * @param {object} o             opcoes de composicao
   * @param {number} canvasW,H     tamanho do alvo final
   */
  render(hdrTex, hdrMaxLod, o, canvasW, canvasH) {
    const gl = this.gl;

    // ---- adaptacao de exposicao (alvo 1x1, ping-pong) ----
    if (o.autoExposure) {
      const src = this.adapt[this.adaptIdx];
      const dst = this.adapt[1 - this.adaptIdx];
      dst.bind();
      this.adaptProg.use()
        .tex('uHdr', 0, hdrTex)
        .tex('uPrev', 1, src.texture)
        .f('uRate', this.adaptPrimed ? (o.adaptRate ?? 0.06) : 1.0)
        .f('uMaxLod', hdrMaxLod);
      this.quad.draw();
      this.adaptIdx = 1 - this.adaptIdx;
      this.adaptPrimed = true;
    }

    // ---- bloom ----
    if (o.bloom > 0.0005) {
      this.chainA[0].bind();
      this.prefilter.use()
        .tex('uTex', 0, hdrTex)
        .tex('uAdapt', 1, this.adapt[this.adaptIdx].texture)
        .f('uThreshold', o.bloomThreshold)
        .f('uKnee', o.bloomThreshold * 0.55)
        .f('uExposure', o.exposure)
        .int('uAutoExposure', o.autoExposure ? 1 : 0)
        .f('uAutoKey', o.autoKey)
        .f('uMaxExposure', o.maxExposure);
      this.quad.draw();

      for (let i = 0; i < LEVELS; i++) {
        if (i > 0) {
          // reduz do nivel anterior (ja desfocado): desfoque progressivo barato
          this.chainA[i].bind();
          this.up.use()
            .tex('uTex', 0, this.chainA[i - 1].texture)
            .tex('uPrev', 1, this.chainA[i - 1].texture)
            .f('uMix', 0.0);
          this.quad.draw();
        }
        const w = this.chainA[i].width, h = this.chainA[i].height;
        this.chainB[i].bind();
        this.blur.use().tex('uTex', 0, this.chainA[i].texture).v2('uDir', 1 / w, 0);
        this.quad.draw();
        this.chainA[i].bind();
        this.blur.use().tex('uTex', 0, this.chainB[i].texture).v2('uDir', 0, 1 / h);
        this.quad.draw();
      }
      // acumula de volta das escalas grandes para as pequenas
      for (let i = LEVELS - 1; i > 0; i--) {
        this.chainB[i - 1].bind();
        this.up.use()
          .tex('uTex', 0, this.chainA[i - 1].texture)
          .tex('uPrev', 1, this.chainA[i].texture)
          .f('uMix', 0.75);
        this.quad.draw();
        // copia de volta
        this.chainA[i - 1].bind();
        this.up.use()
          .tex('uTex', 0, this.chainB[i - 1].texture)
          .tex('uPrev', 1, this.chainB[i - 1].texture)
          .f('uMix', 0.0);
        this.quad.draw();
      }
    }

    // ---- composicao final na tela ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvasW, canvasH);
    const cp = this.composite.use();
    cp.tex('uHdr', 0, hdrTex)
      .tex('uBloom', 1, this.chainA[0].texture)
      .tex('uAdapt', 2, this.adapt[this.adaptIdx].texture)
      .f('uExposure', o.exposure)
      .int('uAutoExposure', o.autoExposure ? 1 : 0)
      .f('uAutoKey', o.autoKey)
      .f('uMaxExposure', o.maxExposure)
      .f('uBloomStrength', o.bloom)
      .f('uVignette', o.vignette)
      .f('uContrast', o.contrast)
      .f('uSaturation', o.saturation)
      .int('uTonemap', o.tonemap)
      .f('uMotionBlur', o.motionBlur)
      .v2('uMotionVec', o.motionVec[0], o.motionVec[1])
      .v2('uResolution', canvasW, canvasH)
      .f('uFrame', o.frame % 4096)
      .v2('uFrameUvScale', 1, 1)          // quadro inteiro: mapeamento identidade
      .v2('uFrameUvOffset', 0, 0);
    this.quad.draw();
  }

  dispose() {
    for (const t of [...this.chainA, ...this.chainB, ...this.adapt]) t.dispose();
    this.prefilter.dispose(); this.blur.dispose(); this.up.dispose();
    this.composite.dispose(); this.adaptProg.dispose();
    this.quad.dispose();
  }
}
