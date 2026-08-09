# Changelog

## 2026-08-08 — fases 2 a 5

### Física e simulações

- cadeia explícita de observador ZAMO com Jacobiano oblato, lapse e frame dragging;
- conversão coordenada ↔ velocidade local compartilhada por câmera, nave e predição;
- modelos de disco fino, Page–Thorne, RIAF e cinematográfico;
- solução formal de transferência por célula com emissividade e opacidade separadas;
- TDE com escalas analíticas, fallback e nuvem balística declarada educacional;
- inspiral circular quadrupolar, ringdown Kerr e gate obrigatório para dados NR no merger.

### Render e desempenho

- presets LOW/MEDIUM/HIGH/ULTRA/CINEMATIC com pisos científicos explícitos;
- jitter determinístico em captura e perfis científicos;
- telemetria GPU não bloqueante e estimativa conservadora inferior de VRAM;
- renderer aditivo separado para as partículas do TDE;
- compatibilidade EHT restrita a RIAF em 230 GHz.

### Validação e ferramentas

- fixtures ZAMO em Schwarzschild, Kerr e spin quase extremo;
- contornos de sombra por spin e inclinação;
- testes de Page–Thorne, TDE, inspiral, ringdown e catálogo NR;
- harness comum de Firefox/WebGL2 para compilação, render e aplicação;
- migração dos identificadores antigos de qualidade em saves.

## 2026-08-08 — auditoria e endurecimento

- auditoria completa com matriz A–E e plano faseado;
- documentação de arquitetura, física, render, desempenho, exportação e escopo;
- validação de settings/saves e importação JSON visível;
- limite de avanço temporal com diagnóstico;
- plano de captura compartilhado, orçamento de memória e preset 5K;
- semântica de tabs, foco, live regions, zoom e layout móvel;
- servidor local em loopback com contenção de caminho e cabeçalhos básicos;
- `window.KERR` exposto apenas com `?debug=1`.

### Limites conhecidos

- TDE visual não inclui hidrodinâmica, lente ou autogravidade;
- inspiral é quadrupolar, não EOB;
- merger permanece indisponível sem catálogo NR externo com procedência;
- transferência radiativa é paramétrica, não GRMHD nem radiometria absoluta.
