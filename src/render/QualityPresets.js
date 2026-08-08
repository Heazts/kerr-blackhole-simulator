/**
 * Presets de qualidade grafica.
 *
 * SEPARACAO DELIBERADA: estes presets controlam apenas CUSTO e FIDELIDADE
 * NUMERICA. Eles nao mexem em bloom, contraste ou saturacao — isso e trabalho
 * dos perfis REALISTIC / CINEMATIC. Misturar as duas coisas e como ter dois
 * botoes que fazem a mesma coisa pela metade.
 *
 * `renderHeight` e a altura INTERNA de renderizacao, independente do tamanho
 * da janela: a escala de resolucao e recalculada a cada redimensionamento para
 * atingir essa altura. Assim "4K" significa a mesma coisa numa janela pequena
 * ou em tela cheia.
 */

export const QUALITY_PRESETS = {
  hd: {
    label: 'HD — 1280 × 720',
    note: 'Para maquinas modestas. A geodesica continua exata; o que cai e a '
        + 'resolucao e o orcamento de passos.',
    renderHeight: 720,
    maxSteps: 180,
    stepScale: 1.25,
    integrateR: 350,
    skyWidth: 2048,
    starField: 11000,
  },
  qhd: {
    label: '2K — 2560 × 1440',
    note: 'Equilibrio padrao entre nitidez e fluidez.',
    renderHeight: 1440,
    maxSteps: 260,
    stepScale: 1.0,
    integrateR: 500,
    skyWidth: 4096,
    starField: 18000,
  },
  uhd: {
    label: '4K — 3840 × 2160',
    note: 'Nitidez de monitor 4K. Custa ~4x o HD.',
    renderHeight: 2160,
    maxSteps: 320,
    stepScale: 0.95,
    integrateR: 650,
    skyWidth: 4096,
    starField: 18000,
  },
  uhd8k: {
    label: '8K — 7680 × 4320',
    note: 'So faz sentido em GPU de alto desempenho, ou para exportacao.',
    renderHeight: 4320,
    maxSteps: 400,
    stepScale: 0.85,
    integrateR: 800,
    skyWidth: 8192,
    starField: 26000,
  },
  ultra: {
    label: 'Ultra — fidelidade maxima',
    note: 'Prioriza a PRECISAO da geodesica sobre a resolucao: passos menores e '
        + 'esfera de integracao maior. E o modo para medir, nao para voar.',
    renderHeight: 1440,
    maxSteps: 700,
    stepScale: 0.6,
    integrateR: 1600,
    skyWidth: 8192,
    starField: 26000,
  },
  cinematic: {
    label: 'Cinematic — captura',
    note: 'Tudo no maximo. Pensado para gerar imagem parada, nao para tempo real.',
    renderHeight: 2160,
    maxSteps: 900,
    stepScale: 0.55,
    integrateR: 2000,
    skyWidth: 8192,
    starField: 32000,
  },
};

export const QUALITY_ORDER = ['hd', 'qhd', 'uhd', 'uhd8k', 'ultra', 'cinematic'];

/**
 * Escala de resolucao para atingir a altura interna do preset numa janela de
 * `canvasHeight` pixels fisicos.
 *
 * LIMITADA A 1.0 de proposito: `renderHeight` e um TETO, nao um alvo. Passar
 * de 1.0 significaria renderizar acima da resolucao nativa — supersampling em
 * tempo real, que custa o quadrado do fator e nao aparece na tela. Numa janela
 * de 720 linhas, "4K" renderiza em 720; o que o preset ainda muda ali e a
 * precisao da geodesica e a resolucao do ceu. Supersampling de verdade existe,
 * mas na exportacao, que e onde ele faz sentido.
 */
export function scaleForQuality(id, canvasHeight) {
  const q = QUALITY_PRESETS[id] ?? QUALITY_PRESETS.qhd;
  const s = q.renderHeight / Math.max(canvasHeight, 1);
  return Math.max(0.2, Math.min(1.0, s));
}

/** Aplica um preset as configuracoes (sem tocar em estetica) */
export function applyQuality(settings, id) {
  const q = QUALITY_PRESETS[id];
  if (!q) return null;
  settings.set('render.maxSteps', q.maxSteps, true);
  settings.set('render.stepScale', q.stepScale, true);
  settings.set('render.integrateR', q.integrateR, true);
  settings.set('render.quality', id, true);
  return q;
}
