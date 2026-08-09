/**
 * CaptureSystem — exportacao de imagem em alta resolucao.
 *
 * ESTRATEGIA
 *
 * Renderizar 8K de uma vez exigiria um alvo RGBA16F de ~1 GB e estouraria o
 * limite de textura de muitas GPUs. Em vez disso:
 *
 *   1. um passe de QUADRO INTEIRO em baixa resolucao mede a exposicao e
 *      produz o bloom (que e um filtro largo e de baixa frequencia — calcula-lo
 *      em escala reduzida e correto, e evita costura entre ladrilhos);
 *   2. a cena e renderizada em LADRILHOS na resolucao final. Cada raio e
 *      independente dos vizinhos, entao o tracado geodesico e perfeitamente
 *      ladrilhavel: nao existe costura possivel no conteudo;
 *   3. cada ladrilho e composto (exposicao + bloom + tonemap) e lido de volta
 *      para um canvas 2D.
 *
 * SUPERSAMPLING: a cena e renderizada em `supersample`x a resolucao pedida e
 * reduzida por media de caixa na leitura. E antialiasing de verdade — inclui as
 * bordas da sombra e as estrelas puntiformes, que nenhum filtro de tela resolve.
 *
 * METADADOS: canvas.toBlob nao embute EXIF. As imagens saem sem geolocalizacao,
 * sem data/hora, sem informacao de dispositivo — so os dados da imagem.
 */

import { RenderTarget } from './GLUtils.js';

export const EXPORT_FORMATS = {
  png:  { mime: 'image/png',  ext: 'png',  lossless: true,  label: 'PNG (sem perdas)' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg',  lossless: false, label: 'JPEG' },
  webp: { mime: 'image/webp', ext: 'webp', lossless: false, label: 'WebP' },
  avif: { mime: 'image/avif', ext: 'avif', lossless: false, label: 'AVIF' },
};

/** Resolucoes padrao de exportacao */
export const EXPORT_SIZES = [
  { id: 'fhd',  w: 1920, h: 1080, label: '1920 × 1080 (Full HD)' },
  { id: 'qhd',  w: 2560, h: 1440, label: '2560 × 1440 (2K)' },
  { id: 'uhd',  w: 3840, h: 2160, label: '3840 × 2160 (4K)' },
  { id: 'uhd5k', w: 5120, h: 2880, label: '5120 × 2880 (5K)' },
  { id: 'uhd8k', w: 7680, h: 4320, label: '7680 × 4320 (8K)' },
];

/** Enquadramentos para papel de parede */
export const WALLPAPER_PRESETS = [
  { id: 'desktop',   w: 3840, h: 2160, label: 'Desktop 16:9 (4K)' },
  { id: 'ultrawide', w: 3440, h: 1440, label: 'Ultrawide 21:9' },
  { id: 'superwide', w: 5120, h: 1440, label: 'Super ultrawide 32:9' },
  { id: 'tablet',    w: 2732, h: 2048, label: 'Tablet 4:3' },
  { id: 'mobile',    w: 1440, h: 3120, label: 'Celular 9:19.5' },
];

const NAME_BASE = 'BuracoNegro';
const COUNTER_KEY = 'kerr-export-counter';
const MAX_CANVAS_DIMENSION = 16384;
const MAX_ESTIMATED_PEAK_BYTES = 384 * 1024 * 1024;

/** Plano único usado pela interface e pelo executor. */
export function planCapture(width, height, supersample = 2, tileSize = 512) {
  const w = Math.max(64, Math.round(Number(width) || 0));
  const h = Math.max(64, Math.round(Number(height) || 0));
  const ss = Math.max(1, Math.min(3, Math.round(Number(supersample) || 1)));
  const fullW = w * ss, fullH = h * ss;
  const tile = Math.max(64, Math.floor(tileSize / ss) * ss);
  const cols = Math.ceil(fullW / tile), rows = Math.ceil(fullH / tile);
  const finalBytes = w * h * 4;
  // Canvas, cópia de codificação e buffers temporários do tile/passe de exposição.
  const estimatedPeakBytes = Math.ceil(finalBytes * 2.25 + tile * tile * 20 + 1280 * 720 * 16);
  const reasons = [];
  if (w > MAX_CANVAS_DIMENSION || h > MAX_CANVAS_DIMENSION) {
    reasons.push(`dimensao excede o limite conservador de ${MAX_CANVAS_DIMENSION}px`);
  }
  if (estimatedPeakBytes > MAX_ESTIMATED_PEAK_BYTES) {
    reasons.push(`pico estimado de ${(estimatedPeakBytes / 1048576).toFixed(0)} MiB excede 384 MiB`);
  }
  return {
    width: w, height: h, supersample: ss, fullW, fullH, tile,
    cols, rows, tiles: cols * rows, rays: fullW * fullH,
    finalBytes, estimatedPeakBytes, safe: reasons.length === 0, reasons,
  };
}

export class CaptureSystem {
  constructor(renderer) {
    this.renderer = renderer;
    this.gl = renderer.gl;
    this.busy = false;
    this.lastInfo = null;
    /** ladrilho maximo; limitado pela GPU e pela memoria de leitura */
    this.tileSize = Math.min(512, renderer.caps.maxTextureSize);
    this._ldr = null;
    this._formatSupport = null;
  }

  /** Detecta quais formatos o navegador realmente codifica */
  async detectFormats() {
    if (this._formatSupport) return this._formatSupport;
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const out = {};
    for (const [key, f] of Object.entries(EXPORT_FORMATS)) {
      out[key] = await new Promise((resolve) => {
        try {
          c.toBlob((b) => resolve(!!b && b.type === f.mime), f.mime, 0.9);
        } catch { resolve(false); }
      });
    }
    out.png = true;                        // sempre disponivel por especificacao
    this._formatSupport = out;
    return out;
  }

  /**
   * @param {object} sim        SimulationManager
   * @param {object} o          { width, height, format, quality, supersample, onProgress }
   * @returns {Promise<{blob: Blob, name: string, info: object}>}
   */
  async capture(sim, o = {}) {
    if (this.busy) throw new Error('captura ja em andamento');
    this.busy = true;
    const gl = this.gl;
    const r = this.renderer;

    const plan = planCapture(o.width ?? 3840, o.height ?? 2160,
      o.supersample ?? 2, this.tileSize);
    if (!plan.safe) {
      this.busy = false;
      throw new Error(`plano de captura inseguro: ${plan.reasons.join('; ')}`);
    }
    const { width, height, supersample: ss, fullW, fullH, tile, cols, rows, tiles: total } = plan;
    const fmt = EXPORT_FORMATS[o.format] ?? EXPORT_FORMATS.png;
    const onProgress = o.onProgress ?? (() => {});

    // estado a restaurar
    const prev = {
      rw: r.renderWidth, rh: r.renderHeight,
      fov: sim.camera.fov,
      maxSteps: sim.perf.maxSteps,
      stepScale: sim.perf.stepScale,
      adaptive: sim.settings.get('render.adaptiveQuality'),
    };

    const t0 = performance.now();
    try {
      // ---- qualidade de exportacao: sempre no maximo pedido, sem adaptacao ----
      sim.settings.set('render.adaptiveQuality', false, true);
      sim.perf.maxSteps = Math.max(prev.maxSteps, o.maxSteps ?? 360);
      sim.perf.stepScale = Math.min(prev.stepScale, o.stepScale ?? 0.85);

      // A camera enquadra por FOV VERTICAL; ao mudar a proporcao, manter o
      // enquadramento horizontal exige recalcular. Preservamos o campo
      // horizontal para que a composicao vista na tela sobreviva a exportacao.
      const screenAspect = r.width / Math.max(r.height, 1);
      const outAspect = width / height;
      const tanH = Math.tan(prev.fov * 0.5) * screenAspect;   // meia largura
      sim.camera.fov = 2 * Math.atan(tanH / outAspect);

      const state = this._state(sim);

      // ---- 1. passe de quadro inteiro: exposicao + bloom ----
      const pw = Math.min(1280, fullW);
      const ph = Math.max(1, Math.round(pw * fullH / fullW));
      r.tracer.resize(pw, ph);
      r.post.resize(pw, ph);
      r.post.resetAdaptation();
      onProgress({ phase: 'exposicao', done: 0, total: 1 });
      // o passe de medicao usa o angulo por pixel da imagem FINAL, senao as
      // estrelas saem maiores nele e a exposicao fica medida errado
      r.tracer.render(state, null, sim.camera.fov / fullH);
      r.post.render(r.tracer.texture, r.tracer.target.maxLod,
        this._postOpts(sim, fullW, fullH), pw, ph);

      // ---- 2. ladrilhos ----
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: false });

      r.tracer.resize(tile, tile);
      this._ensureLdr(tile);
      const opts = this._postOpts(sim, fullW, fullH);
      const buf = new Uint8Array(tile * tile * 4);

      let n = 0;
      for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
          const ox = tx * tile, oy = ty * tile;

          r.tracer.render(state, { x: ox, y: oy, fullW, fullH });
          r.post.compositeTile(r.tracer.texture, opts, this._ldr.fbo, tile, tile, {
            sx: tile / fullW, sy: tile / fullH,
            ox: ox / fullW,   oy: oy / fullH,
          });

          gl.bindFramebuffer(gl.FRAMEBUFFER, this._ldr.fbo);
          gl.readPixels(0, 0, tile, tile, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);

          this._blit(ctx, buf, tile, ox, oy, ss, width, height, fullH);

          n++;
          onProgress({ phase: 'renderizando', done: n, total });
          // devolve o controle ao navegador: sem isso a aba congela e o
          // watchdog da GPU pode matar o contexto numa exportacao 8K
          await new Promise((res) => setTimeout(res, 0));
        }
      }

      // ---- 3. codificacao ----
      onProgress({ phase: 'codificando', done: total, total });
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error(`formato nao suportado: ${fmt.mime}`))),
          fmt.mime,
          fmt.lossless ? undefined : (o.quality ?? 0.95),
        );
      });

      const name = `${NAME_BASE}${this._nextSuffix()}.${fmt.ext}`;
      this.lastInfo = {
        width, height, supersample: ss, tiles: total,
        estimatedPeakBytes: plan.estimatedPeakBytes,
        format: fmt.mime, bytes: blob.size,
        seconds: (performance.now() - t0) / 1000,
        name,
      };
      return { blob, name, info: this.lastInfo };
    } finally {
      // ---- restaura ----
      sim.camera.fov = prev.fov;
      sim.perf.maxSteps = prev.maxSteps;
      sim.perf.stepScale = prev.stepScale;
      sim.settings.set('render.adaptiveQuality', prev.adaptive, true);
      r.tracer.resize(prev.rw, prev.rh);
      r.post.resize(prev.rw, prev.rh);
      r.post.resetAdaptation();
      this.busy = false;
    }
  }

  /** Baixa o blob com o nome padrao do projeto */
  download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }

  /* ------------------------------------------------------------------ */

  _state(sim) {
    return {
      camera: sim.camera, blackHole: sim.blackHole, settings: sim.settings,
      fo: sim.fo, universe: sim.universe, perf: sim.perf, time: sim.time,
      skyTexture: this.renderer.sky.texture,
    };
  }

  _postOpts(sim, frameW, frameH) {
    const s = sim.settings;
    return {
      exposure: s.get('render.exposure'),
      autoExposure: s.get('render.autoExposure'),
      autoKey: s.get('render.autoKey'),
      // Teto da auto-exposicao: mantem o ceu VAZIO escuro. O piso de brilho
      // do fundo e ~0.0018 (ver SKY_BG_FS); queremos que ele nunca passe de
      // ~0.016 na tela antes do tonemap.
      maxExposure: 0.016 / Math.max(0.0018 * s.get('render.skyBoost'), 1e-6),
      adaptRate: 1,
      bloom: s.get('render.bloom'),
      bloomThreshold: s.get('render.bloomThreshold'),
      vignette: s.get('render.vignette'),
      contrast: s.get('render.contrast'),
      saturation: s.get('render.saturation'),
      tonemap: s.get('render.tonemap'),
      motionBlur: 0,
      motionVec: [0, 0],
      frame: 0,
      frameW, frameH,
    };
  }

  _ensureLdr(size) {
    const gl = this.gl;
    if (this._ldr && this._ldr.width === size) return;
    this._ldr?.dispose();
    this._ldr = new RenderTarget(gl, size, size, {
      internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE,
      filter: gl.NEAREST,
    });
  }

  /**
   * Copia um ladrilho lido da GPU para o canvas 2D.
   *
   * Duas conversoes de coordenada acontecem aqui, e as duas sao faceis de
   * errar:
   *   - WebGL tem a origem EMBAIXO; ImageData tem a origem EM CIMA;
   *   - com supersampling, `ss` x `ss` pixels da GPU viram um pixel de saida
   *     (media de caixa).
   *
   * Por isso o mapeamento e feito de forma explicita, do pixel de SAIDA para
   * o pixel do ladrilho, com verificacao de limites: ladrilhos de borda cobrem
   * so parte da imagem, e o ultimo ladrilho pode ultrapassar a altura total.
   */
  _blit(ctx, buf, tile, ox, oy, ss, outW, outH, fullH) {
    // faixa de colunas de saida coberta por este ladrilho
    const x0 = Math.max(0, Math.ceil(ox / ss));
    const x1 = Math.min(outW, Math.floor((ox + tile) / ss));
    // linhas: o ladrilho cobre y_gl em [oy, oy+tile) de baixo para cima,
    // que em coordenada de cima para baixo e [fullH-oy-tile, fullH-oy)
    const y0 = Math.max(0, Math.ceil((fullH - oy - tile) / ss));
    const y1 = Math.min(outH, Math.floor((fullH - oy) / ss));
    if (x1 <= x0 || y1 <= y0) return;

    const dw = x1 - x0, dh = y1 - y0;
    const img = ctx.createImageData(dw, dh);
    const out = img.data;

    for (let yo = y0; yo < y1; yo++) {
      for (let xo = x0; xo < x1; xo++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let sy = 0; sy < ss; sy++) {
          const yTopDown = yo * ss + sy;             // linha na imagem cheia
          const ty = (fullH - 1 - yTopDown) - oy;    // linha dentro do ladrilho
          if (ty < 0 || ty >= tile) continue;
          for (let sx = 0; sx < ss; sx++) {
            const tx = xo * ss + sx - ox;
            if (tx < 0 || tx >= tile) continue;
            const i = (ty * tile + tx) * 4;
            r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; n++;
          }
        }
        const k = n ? 1 / n : 0;
        const o = ((yo - y0) * dw + (xo - x0)) * 4;
        out[o] = r * k; out[o + 1] = g * k; out[o + 2] = b * k; out[o + 3] = 255;
      }
    }
    ctx.putImageData(img, x0, y0);
  }

  _nextSuffix() {
    let n = 0;
    try { n = parseInt(localStorage.getItem(COUNTER_KEY) ?? '0', 10) || 0; } catch { /* sem storage */ }
    n++;
    try { localStorage.setItem(COUNTER_KEY, String(n)); } catch { /* ignora */ }
    return n === 1 ? '' : `-${String(n - 1).padStart(2, '0')}`;
  }

  dispose() { this._ldr?.dispose(); this._ldr = null; }
}
