/**
 * SettingsManager — estado unico de configuracao, com esquema declarativo.
 *
 * Cada entrada declara tambem sua CLASSIFICACAO DE FIDELIDADE:
 *   'exact'  — resultado de fisica exata (ou de solucao fechada conhecida)
 *   'approx' — aproximacao matematica documentada
 *   'visual' — efeito puramente estetico, sem valor cientifico
 *
 * A interface exibe esse rotulo ao lado de cada controle. Nada de vender
 * efeito bonito como resultado cientifico.
 */

import { bus } from './EventBus.js';

export const SCHEMA = {
  // ---------- buraco negro ----------
  'bh.massSun':        { def: 1e6, min: 1, max: 1e10, log: true, label: 'Massa', unit: 'M☉', fid: 'exact' },
  'bh.spin':           { def: 0.9, min: 0, max: 0.999, step: 0.001, label: 'Spin a*', fid: 'exact' },
  'bh.prograde':       { def: true, label: 'Disco progrado', fid: 'exact' },
  'bh.tiltDeg':        { def: 24, min: 0, max: 90, step: 0.5, label: 'Inclinacao do eixo', unit: '°', fid: 'exact' },
  'bh.tiltAzimuth':    { def: 0, min: 0, max: 360, step: 1, label: 'Azimute do eixo', unit: '°', fid: 'exact' },

  // ---------- disco ----------
  'disk.enabled':      { def: true, label: 'Disco de acrecao', fid: 'approx' },
  'disk.model':        { def: 'nt', options: ['thin', 'nt', 'riaf', 'cinematic'], label: 'Modelo de acrecao', fid: 'approx' },
  'disk.band':         { def: 'bolometric', options: ['bolometric', 'radio', 'optical', 'xray', 'eht230'], label: 'Banda de observacao', fid: 'approx' },
  'disk.instrument':   { def: 'none', options: ['none', 'eht2017'], label: 'Resposta instrumental', fid: 'approx' },
  'disk.inner':        { def: 0, min: 0, max: 20, step: 0.1, label: 'Raio interno (0 = ISCO)', unit: 'r_g', fid: 'exact' },
  'disk.outer':        { def: 24, min: 4, max: 120, step: 0.5, label: 'Raio externo', unit: 'r_g', fid: 'approx' },
  'disk.thickness':    { def: 0.06, min: 0.005, max: 0.5, step: 0.005, label: 'Espessura H/R', fid: 'approx' },
  'disk.density':      { def: 1.0, min: 0.05, max: 6, step: 0.05, label: 'Quantidade de materia', fid: 'approx' },
  'disk.eddington':    { def: 0.1, min: 1e-8, max: 1, log: true, label: 'Taxa de acrecao L/L_Edd', fid: 'approx' },
  'disk.tempScale':    { def: 1.0, min: 0.05, max: 8, step: 0.05, label: 'Escala de temperatura', fid: 'visual' },
  'disk.turbulence':   { def: 1.0, min: 0, max: 2, step: 0.05, label: 'Turbulencia', fid: 'visual' },
  'disk.emisSlope':    { def: 3.0, min: 0.5, max: 4, step: 0.05, label: 'Perfil de emissividade (r^-p)', fid: 'approx' },

  // ---------- jatos ----------
  'jets.enabled':      { def: false, label: 'Jatos relativisticos', fid: 'visual' },
  'jets.power':        { def: 1.0, min: 0.1, max: 4, step: 0.1, label: 'Potencia do jato', fid: 'visual' },
  'jets.opening':      { def: 6, min: 1, max: 30, step: 0.5, label: 'Abertura', unit: '°', fid: 'visual' },
  'jets.length':       { def: 400, min: 50, max: 3000, step: 10, label: 'Alcance', unit: 'r_g', fid: 'visual' },

  // ---------- relatividade ----------
  'relativity.lensing':    { def: true, label: 'Lente gravitacional (Kerr RK4)', fid: 'exact' },
  'relativity.aberration': { def: true, label: 'Aberracao do observador (referencial aprox.)', fid: 'approx' },
  'relativity.doppler':    { def: true, label: 'Doppler do observador (referencial aprox.)', fid: 'approx' },
  'relativity.beaming':    { def: true, label: 'Beaming do observador (referencial aprox.)', fid: 'approx' },
  'relativity.redshift':   { def: true, label: 'Redshift no traçado Kerr', fid: 'approx' },
  'relativity.strength':   { def: 1.0, min: 0, max: 1, step: 0.05, label: 'Escala do movimento do observador', fid: 'visual' },
  'relativity.timeDilation': { def: true, label: 'Dilatacao temporal', fid: 'exact' },

  // ---------- fisica ----------
  'physics.gravityMode': { def: '1pn', options: ['newton', '1pn'], label: 'Gravidade de campo fraco', fid: 'approx' },
  'physics.limitToC':    { def: true, label: 'Limitar velocidade a c', fid: 'exact' },
  'physics.tidalWarn':   { def: true, label: 'Alertas de mare', fid: 'exact' },

  // ---------- eventos transitorios ----------
  'events.mode':          { def: 'none', options: ['none', 'tde', 'binary'], label: 'Simulacao transitoria', fid: 'approx' },
  'events.starMassSun':   { def: 1, min: 0.08, max: 100, log: true, label: 'Massa da estrela', unit: 'M☉', fid: 'approx' },
  'events.starRadiusSun': { def: 1, min: 0.1, max: 1000, log: true, label: 'Raio da estrela', unit: 'R☉', fid: 'approx' },
  'events.tdeBeta':       { def: 1, min: 0.2, max: 8, step: 0.05, label: 'Penetracao beta = r_t/r_p', fid: 'approx' },
  'events.binaryM1Sun':   { def: 36, min: 1, max: 1e5, log: true, label: 'Massa primaria', unit: 'M☉', fid: 'approx' },
  'events.binaryM2Sun':   { def: 29, min: 1, max: 1e5, log: true, label: 'Massa secundaria', unit: 'M☉', fid: 'approx' },
  'events.gwFrequency':   { def: 30, min: 1e-4, max: 2000, log: true, label: 'Frequencia GW', unit: 'Hz', fid: 'approx' },
  'events.distanceMpc':   { def: 410, min: 0.001, max: 1e5, log: true, label: 'Distancia de luminosidade', unit: 'Mpc', fid: 'approx' },
  'events.finalSpin':     { def: 0.68, min: 0, max: 0.999, step: 0.001, label: 'Spin final (ringdown)', fid: 'approx' },

  // ---------- render ----------
  'render.quality':      { def: 'medium', options: ['low','medium','high','ultra','cinematic'],
                           label: 'Preset de qualidade', fid: 'exact' },
  'render.resolutionScale': { def: 1.0, min: 0.3, max: 1.5, step: 0.05, label: 'Escala de resolucao', fid: 'visual' },
  'render.maxSteps':     { def: 260, min: 60, max: 1400, step: 10, label: 'Passos de integracao', fid: 'exact' },
  'render.stepScale':    { def: 1.0, min: 0.3, max: 3, step: 0.05, label: 'Tamanho do passo', fid: 'exact' },
  'render.integrateR':   { def: 500, min: 120, max: 6000, step: 20, label: 'Raio de integracao', unit: 'r_g', fid: 'approx' },
  'render.fovDeg':       { def: 62, min: 12, max: 118, step: 1, label: 'Campo de visao', unit: '°', fid: 'exact' },
  'render.exposure':     { def: 1.0, min: 0.01, max: 60, log: true, label: 'Exposicao', fid: 'visual' },
  'render.autoExposure': { def: true, label: 'Exposicao automatica', fid: 'visual' },
  'render.autoKey':      { def: 0.55, min: 0.05, max: 2.0, step: 0.01, label: 'Alvo da auto exposicao (realce)', fid: 'visual' },
  'render.bloom':        { def: 0.30, min: 0, max: 2, step: 0.02, label: 'Bloom', fid: 'visual' },
  'render.bloomThreshold': { def: 1.1, min: 0.2, max: 6, step: 0.05, label: 'Limiar do bloom', fid: 'visual' },
  'render.tonemap':      { def: 0, options: [0, 1, 2], label: 'Tonemapping', fid: 'visual' },
  'render.contrast':     { def: 1.0, min: 0.6, max: 1.8, step: 0.02, label: 'Contraste', fid: 'visual' },
  'render.saturation':   { def: 1.0, min: 0, max: 2, step: 0.02, label: 'Saturacao', fid: 'visual' },
  'render.vignette':     { def: 0.15, min: 0, max: 1, step: 0.02, label: 'Vinheta', fid: 'visual' },
  'render.motionBlur':   { def: 0.0, min: 0, max: 1, step: 0.05, label: 'Motion blur', fid: 'visual' },
  'render.colorMode':    { def: 0, options: [0, 1], label: 'Cor do disco', fid: 'visual' },
  'render.markers':      { def: false, label: 'Guias de raio minimo (educacional)', fid: 'visual' },
  'render.skyBoost':     { def: 1.0, min: 0.1, max: 6, step: 0.05, label: 'Brilho do ceu', fid: 'visual' },
  'render.starDensity':  { def: 1.0, min: 0.2, max: 4, step: 0.05, label: 'Densidade de estrelas', fid: 'visual' },
  'render.diskBrightness': { def: 1.0, min: 0.05, max: 8, step: 0.05, label: 'Brilho do disco', fid: 'visual' },
  'render.adaptiveQuality': { def: true, label: 'Qualidade adaptativa', fid: 'visual' },

  // ---------- ceu ----------
  'sky.milkyWay':  { def: 1.0, min: 0, max: 4, step: 0.05, label: 'Via Lactea', fid: 'approx' },
  'sky.nebula':    { def: 0.85, min: 0, max: 5, step: 0.05, label: 'Nebulosas', fid: 'visual' },
  'sky.galaxies':  { def: 1.0, min: 0, max: 4, step: 0.05, label: 'Galaxias distantes', fid: 'visual' },
  'sky.dust':      { def: 1.0, min: 0, max: 2, step: 0.05, label: 'Poeira interestelar', fid: 'approx' },

  // ---------- nave ----------
  'ship.maxThrust':  { def: 30, min: 0.1, max: 5000, log: true, label: 'Empuxo maximo', unit: 'm/s²', fid: 'exact' },
  'ship.rcsRate':    { def: 1.2, min: 0.1, max: 6, step: 0.1, label: 'Taxa de rotacao', unit: 'rad/s', fid: 'exact' },
  'ship.damping':    { def: 4.0, min: 0.5, max: 20, step: 0.1, label: 'Amortecimento do RCS', fid: 'visual' },
  'ship.mouseSens':  { def: 1.0, min: 0.1, max: 4, step: 0.05, label: 'Sensibilidade do mouse', fid: 'visual' },
  'ship.invertY':    { def: false, label: 'Inverter eixo Y', fid: 'visual' },

  // ---------- tempo ----------
  'time.scale':      { def: 0, min: -6, max: 12, step: 0.1, label: 'Escala de tempo (log10)', fid: 'exact' },
  'time.paused':     { def: false, label: 'Pausado', fid: 'exact' },

  // ---------- audio ----------
  'audio.enabled':   { def: true, label: 'Audio', fid: 'visual' },
  'audio.volume':    { def: 0.5, min: 0, max: 1, step: 0.02, label: 'Volume', fid: 'visual' },
  'audio.vacuumSilence': { def: true, label: 'Silencio no vacuo', fid: 'exact' },

  // ---------- exportacao ----------
  'export.width':      { def: 3840, min: 640, max: 15360, step: 16, label: 'Largura', unit: 'px', fid: 'exact' },
  'export.height':     { def: 2160, min: 360, max: 8640, step: 16, label: 'Altura', unit: 'px', fid: 'exact' },
  'export.format':     { def: 'png', options: ['png','jpeg','webp','avif'], label: 'Formato', fid: 'exact' },
  'export.quality':    { def: 0.95, min: 0.5, max: 1, step: 0.01, label: 'Qualidade (com perdas)', fid: 'visual' },
  'export.supersample':{ def: 2, min: 1, max: 3, step: 1, label: 'Supersampling', unit: '×', fid: 'exact' },

  // ---------- interface ----------
  'ui.clocks':       { def: false, label: 'Relogios comparativos', fid: 'exact' },
  'ui.units':        { def: 'auto', options: ['auto', 'm', 'km', 'au', 'ly', 'pc', 'Rs'], label: 'Unidade de comprimento', fid: 'exact' },
  'ui.trajectory':   { def: false, label: 'Trajetoria prevista', fid: 'exact' },
};

const KEY = 'kerr-sim-settings-v1';

export class SettingsManager {
  constructor() {
    this.values = {};
    for (const [k, s] of Object.entries(SCHEMA)) this.values[k] = s.def;
    this.profile = 'realistic';
  }

  get(k) { return this.values[k]; }
  meta(k) { return SCHEMA[k]; }

  set(k, v, silent = false) {
    const s = SCHEMA[k];
    if (!s) { console.warn('config desconhecida:', k); return false; }
    if (typeof s.def === 'number') {
      v = Number(v);
      if (!Number.isFinite(v)) return false;
      if (s.min !== undefined) v = Math.max(s.min, v);
      if (s.max !== undefined) v = Math.min(s.max, v);
    }
    if (typeof s.def === 'boolean') {
      if (typeof v !== 'boolean') return false;
    }
    if (s.options && !s.options.includes(v)) return false;
    if (this.values[k] === v) return true;
    this.values[k] = v;
    if (!silent) bus.emit('settings:changed', k, v);
    return true;
  }

  /** Aplica um conjunto de configuracoes (perfil) de uma vez */
  applyProfile(name, profiles) {
    const p = profiles[name];
    if (!p) return;
    for (const [k, v] of Object.entries(p.settings)) this.set(k, v, true);
    if (name === 'realistic' || name === 'cinematic') this.profile = name;
    bus.emit('settings:profile', name, p);
    bus.emit('settings:changed', '*', null);
  }

  toJSON() { return { version: 1, profile: this.profile, values: { ...this.values } }; }

  fromJSON(o, { strict = false } = {}) {
    if (!o || o.version !== 1 || !o.values || typeof o.values !== 'object'
        || Array.isArray(o.values)) return false;
    const previousValues = this.values;
    const previousProfile = this.profile;
    this.values = { ...previousValues };
    const rejected = [];
    for (const [k, v] of Object.entries(o.values)) {
      const migrated = k === 'render.quality'
        ? ({ hd: 'low', qhd: 'medium', uhd: 'high', uhd8k: 'high' }[v] ?? v)
        : v;
      if (!(k in SCHEMA) || !this.set(k, migrated, true)) rejected.push(k);
    }
    if (o.profile === 'realistic' || o.profile === 'cinematic') this.profile = o.profile;
    this.lastImportReport = {
      accepted: Object.keys(this.values).filter((k) => this.values[k] !== previousValues[k]),
      rejected,
    };
    if (strict && rejected.length) {
      this.values = previousValues;
      this.profile = previousProfile;
      return false;
    }
    bus.emit('settings:changed', '*', null);
    return true;
  }

  saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(this.toJSON())); return true; }
    catch { return false; }
  }
  loadLocal() {
    try {
      const s = localStorage.getItem(KEY);
      if (!s) return false;
      return this.fromJSON(JSON.parse(s));
    } catch { return false; }
  }
  resetDefaults() {
    for (const [k, s] of Object.entries(SCHEMA)) this.values[k] = s.def;
    this.profile = 'realistic';
    bus.emit('settings:changed', '*', null);
  }
}
