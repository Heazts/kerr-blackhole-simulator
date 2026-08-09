/**
 * Utilidades WebGL2: compilacao de shaders com relatorio de erro legivel,
 * cache de uniforms, framebuffers HDR e quad de tela cheia.
 */

export class GLError extends Error {}

export function compileShader(gl, type, source, label = 'shader') {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || '';
    gl.deleteShader(sh);
    throw new GLError(`[${label}] falha na compilacao:\n${log}\n${annotate(source, log)}`);
  }
  return sh;
}

/** Anexa as linhas citadas no log de erro, para depuracao rapida */
function annotate(src, log) {
  const lines = src.split('\n');
  const nums = new Set();
  const re = /(?:ERROR|WARNING):\s*\d+:(\d+)/g;
  let m;
  while ((m = re.exec(log))) nums.add(parseInt(m[1], 10));
  if (!nums.size) return '';
  const out = [];
  for (const n of [...nums].sort((a, b) => a - b)) {
    for (let i = Math.max(1, n - 2); i <= Math.min(lines.length, n + 2); i++) {
      out.push(`${i === n ? '>>' : '  '} ${i}: ${lines[i - 1]}`);
    }
    out.push('');
  }
  return out.join('\n');
}

export function createProgram(gl, vsSrc, fsSrc, label = 'program') {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}.vs`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}.fs`);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new GLError(`[${label}] falha na ligacao:\n${log}`);
  }
  return p;
}

/** Programa com cache automatico de localizacoes de uniforms */
export class Program {
  constructor(gl, vs, fs, label) {
    this.gl = gl;
    this.label = label;
    this.handle = createProgram(gl, vs, fs, label);
    this._loc = new Map();
  }
  use() { this.gl.useProgram(this.handle); return this; }
  loc(name) {
    if (!this._loc.has(name)) this._loc.set(name, this.gl.getUniformLocation(this.handle, name));
    return this._loc.get(name);
  }
  int(n, v)   { const l = this.loc(n); if (l) this.gl.uniform1i(l, v); return this; }
  f(n, v)     { const l = this.loc(n); if (l) this.gl.uniform1f(l, v); return this; }
  v2(n, x, y) { const l = this.loc(n); if (l) this.gl.uniform2f(l, x, y); return this; }
  v3(n, x, y, z) { const l = this.loc(n); if (l) this.gl.uniform3f(l, x, y, z); return this; }
  vec3(n, v)  { const l = this.loc(n); if (l) this.gl.uniform3f(l, v.x, v.y, v.z); return this; }
  fa(n, arr)  { const l = this.loc(n); if (l) this.gl.uniform1fv(l, arr); return this; }
  v4a(n, arr) { const l = this.loc(n); if (l) this.gl.uniform4fv(l, arr); return this; }
  mat3(n, m)  { const l = this.loc(n); if (l) this.gl.uniformMatrix3fv(l, false, m); return this; }
  tex(n, unit, texture) {
    const l = this.loc(n);
    if (l) {
      this.gl.activeTexture(this.gl.TEXTURE0 + unit);
      this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
      this.gl.uniform1i(l, unit);
    }
    return this;
  }
  dispose() { this.gl.deleteProgram(this.handle); }
}

/** Framebuffer com anexo de cor unico */
export class RenderTarget {
  constructor(gl, w, h, opts = {}) {
    this.gl = gl;
    this.width = Math.max(1, w | 0);
    this.height = Math.max(1, h | 0);
    this.internalFormat = opts.internalFormat ?? gl.RGBA16F;
    this.format = opts.format ?? gl.RGBA;
    this.type = opts.type ?? gl.HALF_FLOAT;
    this.filter = opts.filter ?? gl.LINEAR;
    this.wrap = opts.wrap ?? gl.CLAMP_TO_EDGE;
    this.wrapS = opts.wrapS ?? this.wrap;
    this.mipmap = opts.mipmap ?? false;
    this._create();
  }
  _create() {
    const gl = this.gl;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.internalFormat, this.width, this.height, 0,
      this.format, this.type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER,
      this.mipmap ? gl.LINEAR_MIPMAP_LINEAR : this.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, this.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, this.wrapS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, this.wrap);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (st !== gl.FRAMEBUFFER_COMPLETE) {
      throw new GLError(`framebuffer incompleto (0x${st.toString(16)}) ${this.width}x${this.height}`);
    }
  }
  resize(w, h) {
    w = Math.max(1, w | 0); h = Math.max(1, h | 0);
    if (w === this.width && h === this.height) return;
    this.dispose();
    this.width = w; this.height = h;
    this._create();
  }
  bind() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.width, this.height);
    return this;
  }
  generateMipmap() {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /**
   * Troca o filtro de minificacao.
   *
   * ATENCAO: uma textura com filtro de mipmap e SEM mipmaps alocados e
   * "incompleta" pela especificacao do WebGL, e amostra-la devolve preto —
   * silenciosamente, sem erro. Sempre que se deixa de chamar generateMipmap
   * e preciso voltar o filtro para LINEAR.
   */
  setMinFilter(filter) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  }
  get maxLod() { return Math.log2(Math.max(this.width, this.height)); }
  dispose() {
    this.gl.deleteTexture(this.texture);
    this.gl.deleteFramebuffer(this.fbo);
  }
}

/** Quad de tela cheia reutilizavel */
export class FullscreenQuad {
  constructor(gl) {
    this.gl = gl;
    this.vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.buffer = buf;
  }
  draw() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  dispose() {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.buffer);
  }
}

/** Verifica as extensoes necessarias e devolve um relatorio de capacidades */
export function probeCapabilities(gl) {
  const colorFloat = gl.getExtension('EXT_color_buffer_float');
  const floatLinear = gl.getExtension('OES_texture_float_linear');
  const halfLinear = gl.getExtension('OES_texture_half_float_linear');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    colorFloat: !!colorFloat,
    floatLinear: !!floatLinear,
    halfFloatLinear: !!halfLinear || !!floatLinear,
    aniso,
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    maxRenderbuffer: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    maxFragUniforms: gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS),
    vendor: debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : 'desconhecido',
    renderer: debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : 'desconhecido',
  };
}
