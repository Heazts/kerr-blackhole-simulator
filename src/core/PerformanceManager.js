/**
 * PerformanceManager — mede o custo por quadro e ajusta a qualidade sem
 * mexer na fisica.
 *
 * Ordem de degradacao (do menos ao mais perceptivel cientificamente):
 *   1. escala de resolucao
 *   2. numero maximo de passos da integracao geodesica
 *   3. tamanho do passo (ultimo recurso — afeta a precisao da geodesica,
 *      por isso e limitado e reportado no painel)
 */

import { QUALITY_PRESETS } from '../render/QualityPresets.js';

export class PerformanceManager {
  constructor(settings) {
    this.settings = settings;
    this.samples = new Float64Array(60);
    this.idx = 0;
    this.count = 0;
    this.fps = 60;
    this.frameMs = 16.7;
    this.targetMs = 1000 / 55;
    this.cooldown = 0;
    this.resolutionScale = settings.get('render.resolutionScale');
    this.baseResolutionScale = this.resolutionScale;
    this.maxSteps = settings.get('render.maxSteps');
    this.stepScale = settings.get('render.stepScale');
    this.degraded = false;
    this.lastAction = '';
  }

  syncFromSettings() {
    this.resolutionScale = this.baseResolutionScale;
    this.maxSteps = this.settings.get('render.maxSteps');
    this.stepScale = this.settings.get('render.stepScale');
    this.degraded = false;
    this.lastAction = '';
  }

  /** Recebe a escala resultante do teto do preset × escolha do usuário. */
  setResolutionBase(value) {
    const next = Math.max(0.2, Math.min(1.5, Number(value) || 1));
    const wasAtBase = Math.abs(this.resolutionScale - this.baseResolutionScale) < 1e-3;
    this.baseResolutionScale = next;
    if (wasAtBase || !this.settings.get('render.adaptiveQuality') || this.resolutionScale > next) {
      this.resolutionScale = next;
    }
  }

  sample(dtMs) {
    this.samples[this.idx] = dtMs;
    this.idx = (this.idx + 1) % this.samples.length;
    this.count = Math.min(this.count + 1, this.samples.length);
    let s = 0;
    for (let i = 0; i < this.count; i++) s += this.samples[i];
    this.frameMs = s / this.count;
    this.fps = 1000 / Math.max(this.frameMs, 0.1);
  }

  /** Ajuste adaptativo; chamado uma vez por quadro */
  update(dtMs) {
    this.sample(dtMs);
    if (!this.settings.get('render.adaptiveQuality')) {
      this.syncFromSettings();
      return;
    }
    if (this.cooldown > 0) { this.cooldown--; return; }
    if (this.count < 8) return;

    const baseRes = this.baseResolutionScale;
    const baseSteps = this.settings.get('render.maxSteps');
    const scientific = this.settings.profile === 'realistic';
    const budget = QUALITY_PRESETS[this.settings.get('render.quality')] ?? QUALITY_PRESETS.medium;
    const minSteps = scientific ? Math.min(baseSteps, budget.minScientificSteps) : 70;
    const minResolution = scientific ? budget.minResolutionScale : 0.25;

    if (this.frameMs > this.targetMs * 1.35) {
      /* Resposta PROPORCIONAL ao quanto se esta fora do alvo.
         Um degrau fixo de 15% levaria mais de cem quadros para sair de 0.75
         ate 0.25 — em uma maquina que roda a 2 fps isso e quase um minuto de
         travamento antes de melhorar. O custo escala com a area, entao o
         fator de resolucao certo e sqrt(alvo/medido). */
      const over = this.frameMs / this.targetMs;
      if (this.resolutionScale > minResolution) {
        const want = this.resolutionScale / Math.sqrt(Math.min(over, 6));
        this.resolutionScale = Math.max(minResolution, Math.min(this.resolutionScale * 0.97, want));
        this.lastAction = 'resolucao ↓';
      } else if (this.maxSteps > minSteps) {
        this.maxSteps = Math.max(minSteps, Math.floor(this.maxSteps / Math.min(over, 2.2)));
        this.lastAction = 'passos ↓';
      } else if (!scientific && this.stepScale < 2.2) {
        this.stepScale = Math.min(2.2, this.stepScale * 1.15);
        this.lastAction = 'passo maior ↓precisao';
      } else if (scientific) {
        this.lastAction = 'piso cientifico';
      }
      this.degraded = true;
      /* Espera de ~300 ms de TEMPO REAL, nao um numero fixo de quadros.
         Numa GPU que faz 1 fps, 12 quadros de espera seriam 12 segundos de
         tela travada antes da proxima correcao. */
      this.cooldown = Math.max(2, Math.round(300 / Math.max(this.frameMs, 1)));
    } else if (this.frameMs < this.targetMs * 0.7) {
      if (this.stepScale > this.settings.get('render.stepScale')) {
        this.stepScale = Math.max(this.settings.get('render.stepScale'), this.stepScale * 0.94);
        this.lastAction = 'passo menor ↑precisao';
      } else if (this.maxSteps < baseSteps) {
        this.maxSteps = Math.min(baseSteps, Math.floor(this.maxSteps * 1.1) + 4);
        this.lastAction = 'passos ↑';
      } else if (this.resolutionScale < baseRes) {
        this.resolutionScale = Math.min(baseRes, this.resolutionScale * 1.06);
        this.lastAction = 'resolucao ↑';
      } else {
        this.degraded = false;
        this.lastAction = '';
      }
      this.cooldown = 45;
    }
  }

  get report() {
    return {
      fps: this.fps,
      frameMs: this.frameMs,
      resolutionScale: this.resolutionScale,
      configuredResolutionScale: this.settings.get('render.resolutionScale'),
      configuredMaxSteps: this.settings.get('render.maxSteps'),
      maxSteps: this.maxSteps,
      stepScale: this.stepScale,
      degraded: this.degraded,
      accuracyDegraded: this.maxSteps < this.settings.get('render.maxSteps')
        || this.stepScale > this.settings.get('render.stepScale') + 1e-6,
      action: this.lastAction,
    };
  }
}
