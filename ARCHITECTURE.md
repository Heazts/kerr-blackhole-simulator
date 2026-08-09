# Arquitetura

## Objetivo

O projeto é uma aplicação WebGL2 sem dependências externas. A arquitetura separa
estado físico em JavaScript `Float64`, traçado relativístico em GLSL e interface
DOM. [AUDIT.md](AUDIT.md) contém a linha de base e os riscos conhecidos.

## Camadas

```text
main.js
 ├─ core/SimulationManager
 │   ├─ tempo, configurações, persistência e desempenho
 │   ├─ physics/ — Kerr, relatividade e mecânica orbital
 │   ├─ control/ — nave e câmera
 │   └─ universe/ — corpos, presets e catálogo
 ├─ render/Renderer
 │   ├─ RayTracingSystem → GLSL Kerr/bodies/main
 │   ├─ SkyRenderer
 │   ├─ PostProcess
 │   └─ CaptureSystem
 └─ ui/ + audio/
```

`SimulationManager` não desenha. `Renderer` não avança a física. A UI altera
somente `SettingsManager` ou comandos públicos da simulação.

## Fluxo de estado por quadro

1. `InputManager` coleta entrada.
2. `TimeManager` calcula o avanço solicitado.
3. `SimulationManager` limita o avanço pela escala dinâmica e subdivide em até
   24 passos fisicamente resolvidos.
4. Nave, universo, câmera e diagnósticos são atualizados.
5. `Renderer` lê um snapshot do estado e produz HDR, bloom e tonemapping.
6. `PerformanceManager` mede o quadro e pode reduzir o orçamento efetivo.

## Contratos de unidades

- Mundo JavaScript: SI (`m`, `s`, `kg`, `m/s`).
- Kerr próximo: unidades geométricas `G=c=M=1`, com distância dividida por
  `r_g=GM/c²` e tempo por `r_g/c`.
- Boyer–Lindquist descreve o espaço-tempo; a cena usa incorporação
  pseudo-cartesiana oblata.
- Velocidade coordenada e velocidade local ZAMO não são intercambiáveis.
  `ObserverFrame.js` é a fronteira obrigatória: Jacobiano oblato, lapse,
  `omega` e métricas espaciais fazem a conversão bidirecional.

## Estado configurado e efetivo

Configurações representam intenção do usuário. Valores efetivos de resolução,
passos e passo geodésico pertencem a `PerformanceManager.report` e nunca devem
ser gravados de volta sobre a intenção. Exportação congela o estado e desliga a
adaptação durante todos os ladrilhos.

## Persistência

`SettingsManager` é a única fronteira de validação do schema. `SaveSystem`
valida versão, números finitos, limites, vetores e quaternion antes de aplicar um
save. Novas versões devem migrar explicitamente; não aceite objetos futuros por
silêncio.

## Extensões implementadas

- `ObserverFrame`: tétrade, lapse, `omega` e transformações local↔coordenada;
- `AccretionModels`: thin, Page–Thorne, RIAF e gate instrumental;
- `TransientModels`: TDE, inspiral, catálogo NR validado e ringdown;
- `GpuTelemetry` e `TransientRenderSystem` no pipeline de render;
- `tools/webglHarness.mjs` compartilhado pelos três verificadores WebGL.

Próxima extensão estrutural: manifesto A–E serializado junto de cada captura.
