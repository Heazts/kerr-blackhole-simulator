/**
 * Orcamentos explicitos de render. Estes perfis controlam custo e fidelidade
 * numerica; os perfis REALISTIC/CINEMATIC controlam somente a apresentacao.
 */

export const QUALITY_PRESETS = {
  low: {
    label: 'LOW — tempo real economico',
    note: 'Para GPUs modestas. Preserva um piso geodesico quando o perfil cientifico esta ativo.',
    renderHeight: 720, maxSteps: 180, stepScale: 1.25, integrateR: 350,
    skyWidth: 2048, starField: 11000,
    minScientificSteps: 160, minResolutionScale: 0.25, gpuBudgetMB: 192,
  },
  medium: {
    label: 'MEDIUM — equilibrio',
    note: 'Perfil padrao para navegacao e inspecao interativa.',
    renderHeight: 1080, maxSteps: 260, stepScale: 1.0, integrateR: 500,
    skyWidth: 4096, starField: 18000,
    minScientificSteps: 180, minResolutionScale: 0.25, gpuBudgetMB: 384,
  },
  high: {
    label: 'HIGH — medicao interativa',
    note: 'Mais passos e uma esfera de integracao maior, ainda voltado a tempo real.',
    renderHeight: 1440, maxSteps: 420, stepScale: 0.8, integrateR: 900,
    skyWidth: 4096, starField: 22000,
    minScientificSteps: 220, minResolutionScale: 0.30, gpuBudgetMB: 640,
  },
  ultra: {
    label: 'ULTRA — fidelidade maxima',
    note: 'Prioriza a precisao da geodesica; indicado para medidas e comparacoes.',
    renderHeight: 1440, maxSteps: 700, stepScale: 0.6, integrateR: 1600,
    skyWidth: 8192, starField: 26000,
    minScientificSteps: 300, minResolutionScale: 0.35, gpuBudgetMB: 768,
  },
  cinematic: {
    label: 'CINEMATIC — captura',
    note: 'Orcamento maximo para imagem parada; nao implica fidelidade astrofisica do material emissor.',
    renderHeight: 2160, maxSteps: 900, stepScale: 0.55, integrateR: 2000,
    skyWidth: 8192, starField: 32000,
    minScientificSteps: 180, minResolutionScale: 0.25, gpuBudgetMB: 1024,
  },
};

export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra', 'cinematic'];
export const LEGACY_QUALITY = Object.freeze({ hd: 'low', qhd: 'medium', uhd: 'high', uhd8k: 'high' });

export function scaleForQuality(id, canvasHeight) {
  const q = QUALITY_PRESETS[id] ?? QUALITY_PRESETS.medium;
  const s = q.renderHeight / Math.max(canvasHeight, 1);
  return Math.max(0.2, Math.min(1.0, s));
}

export function applyQuality(settings, id) {
  const q = QUALITY_PRESETS[id];
  if (!q) return null;
  settings.set('render.maxSteps', q.maxSteps, true);
  settings.set('render.stepScale', q.stepScale, true);
  settings.set('render.integrateR', q.integrateR, true);
  settings.set('render.quality', id, true);
  return q;
}
