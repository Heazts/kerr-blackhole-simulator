/**
 * Renderer — dono do contexto WebGL2 e da orquestracao dos passos.
 *
 *   [ceu equirretangular, uma vez]
 *        |
 *   [ray tracing de Kerr em HDR]  ->  [bloom + exposicao + tonemap]  ->  tela
 */

import { probeCapabilities, GLError } from './GLUtils.js';
import { SkyRenderer } from './SkyRenderer.js';
import { RayTracingSystem } from './RayTracingSystem.js';
import { PostProcess } from './PostProcess.js';
import { CaptureSystem } from './CaptureSystem.js';
import { QUALITY_PRESETS } from './QualityPresets.js';
import { TransientRenderSystem } from './TransientRenderSystem.js';
import { GpuTelemetry } from './GpuTelemetry.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const attrs = {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
      desynchronized: false,
    };
    const gl = canvas.getContext('webgl2', attrs);
    if (!gl) {
      throw new GLError(
        'WebGL2 nao disponivel neste navegador.\n'
        + 'O simulador precisa de WebGL2 com renderizacao em ponto flutuante.\n'
        + 'Tente Chrome, Edge ou Firefox atualizados, com aceleracao de hardware ligada.');
    }
    this.gl = gl;
    this.caps = probeCapabilities(gl);
    if (!this.caps.colorFloat) {
      throw new GLError(
        'A extensao EXT_color_buffer_float nao esta disponivel.\n'
        + 'Ela e necessaria para o pipeline HDR (o disco de acrecao tem faixa '
        + 'dinamica de varias ordens de grandeza).');
    }

    this.sky = new SkyRenderer(gl, this.caps);
    this.tracer = new RayTracingSystem(gl, this.caps);
    this.transient = new TransientRenderSystem(gl);
    this.post = new PostProcess(gl);
    this.capture = new CaptureSystem(this);
    this.telemetry = new GpuTelemetry(gl);

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 1; this.height = 1;
    this.renderWidth = 1; this.renderHeight = 1;
    this.resize(1, 1);
  }

  buildSky(settings) {
    const q = QUALITY_PRESETS[settings.get('render.quality')] ?? QUALITY_PRESETS.medium;
    this.sky.setResolution(q.skyWidth, q.starField);
    this.sky.build({
      milkyWay: settings.get('sky.milkyWay'),
      nebula: settings.get('sky.nebula'),
      galaxies: settings.get('sky.galaxies'),
      dust: settings.get('sky.dust'),
      starSize: 1.30,
      magLimit: 6.6,
      seed: 3.17,
    });
    this.telemetry.estimate(this.renderWidth, this.renderHeight, this.width, this.height, this.sky.width, this.sky.height);
  }

  resize(cssW, cssH, scale = 1) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(cssW * this.dpr));
    const h = Math.max(1, Math.round(cssH * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w; this.height = h;
    const rw = Math.max(64, Math.round(w * scale));
    const rh = Math.max(64, Math.round(h * scale));
    if (rw !== this.renderWidth || rh !== this.renderHeight) {
      this.renderWidth = rw; this.renderHeight = rh;
      this.tracer.resize(rw, rh);
      this.post.resize(rw, rh);
    }
    this.telemetry.estimate(rw, rh, w, h, this.sky.width, this.sky.height);
  }

  render(state) {
    const gl = this.gl;
    this.telemetry.begin();
    state.skyTexture = this.sky.texture;
    this.tracer.render(state);
    this.transient.render(state, this.tracer.target);

    const s = state.settings;
    this.post.render(
      this.tracer.texture,
      this.tracer.target.maxLod,
      {
        exposure: s.get('render.exposure'),
        autoExposure: s.get('render.autoExposure'),
        autoKey: s.get('render.autoKey'),
        // Teto da auto-exposicao: mantem o ceu VAZIO escuro. O piso de brilho
        // do fundo e ~0.0018 (ver SKY_BG_FS); queremos que ele nunca passe de
        // ~0.016 na tela antes do tonemap.
        maxExposure: 0.016 / Math.max(0.0018 * s.get('render.skyBoost'), 1e-6),
        adaptRate: Math.min(0.5, state.time.dtWall * 1.6),
        bloom: s.get('render.bloom'),
        bloomThreshold: s.get('render.bloomThreshold'),
        vignette: s.get('render.vignette'),
        contrast: s.get('render.contrast'),
        saturation: s.get('render.saturation'),
        tonemap: s.get('render.tonemap'),
        motionBlur: s.get('render.motionBlur'),
        motionVec: state.camera.screenVel,
        frame: state.time.frame,
      },
      this.width, this.height,
    );
    this.telemetry.end();
    gl.flush();
  }

  get info() {
    return {
      vendor: this.caps.vendor,
      renderer: this.caps.renderer,
      maxTextureSize: this.caps.maxTextureSize,
      sky: `${this.sky.width}x${this.sky.height}`,
      stars: this.sky.starCount,
      catalog: this.sky.catalogCount,
    };
  }

  dispose() {
    this.capture.dispose();
    this.sky.dispose();
    this.tracer.dispose();
    this.transient.dispose();
    this.post.dispose();
    this.telemetry.dispose();
  }
}
