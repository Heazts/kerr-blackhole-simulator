/** Telemetria nao bloqueante via EXT_disjoint_timer_query_webgl2. */
export class GpuTelemetry {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = [];
    this.active = null;
    this.gpuMs = null;
    this.vramBytes = 0;
  }

  begin() {
    this.poll();
    if (!this.ext || this.active || this.pending.length >= 4) return;
    const q = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  poll() {
    if (!this.ext || !this.pending.length) return;
    const gl = this.gl, q = this.pending[0];
    if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
    gl.deleteQuery(q); this.pending.shift();
    if (!disjoint && Number.isFinite(ns)) this.gpuMs = ns / 1e6;
  }

  estimate(renderW, renderH, canvasW, canvasH, skyW = 1, skyH = 1) {
    const hdr = renderW * renderH * 8 * 4 / 3; // tracer RGBA16F + mipmaps
    let bloom = 0;
    for (let i = 1; i <= 5; i++) bloom += 2 * Math.max(1, renderW >> i) * Math.max(1, renderH >> i) * 8;
    const sky = skyW * skyH * 8;
    const backbuffer = canvasW * canvasH * 4;
    this.vramBytes = hdr + bloom + sky + backbuffer + 16;
  }

  get report() {
    return { supported: !!this.ext, gpuMs: this.gpuMs, estimatedVramMB: this.vramBytes / 1048576 };
  }

  dispose() {
    if (this.active) this.gl.deleteQuery(this.active);
    for (const q of this.pending) this.gl.deleteQuery(q);
    this.pending.length = 0; this.active = null;
  }
}
