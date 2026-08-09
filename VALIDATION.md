# Validação da intervenção

**Data:** [REDACTED]
**Ambiente:** testes locais em máquinas com navegadores Chromium/Firefox; alguns ambientes headless podem apresentar limitações.

## Resultado

| Camada | Resultado | Evidência |
|---|---|---|
| Estrutura/sintaxe | PASSOU | 56 módulos e 6 shaders GLSL estruturalmente válidos |
| Física e robustez CPU | PASSOU | 156 testes, 0 falhas |
| Observador ZAMO | PASSOU | ida/volta coordenada-local em Schwarzschild, Kerr, equador, campo distante e `a*=0,999` |
| Sombra | PASSOU | fixtures para `a*=0,3`, `0,9`, `0,999` e três inclinações, além do círculo Schwarzschild |
| Acreção/transientes | PASSOU | Page–Thorne, gate EHT, TDE, fallback, inspiral, ringdown e validação NR |
| Inicialização WebGL2 real | PASSOU | boot completo e shader principal compilado em um navegador integrado |
| UI/eventos | PASSOU | TDE, binária, gate NR e quatro modelos de disco exercitados |
| Telemetria | PASSOU | tempo GPU e limite inferior de VRAM atualizam sem leitura síncrona por quadro |
| Responsividade 390×844 | PASSOU | layout empilhado, controles alcançáveis e sem overflow horizontal do documento |
| Console | PASSOU | sem erros ou warnings durante os fluxos inspecionados |
| Scripts Firefox | BLOQUEADO EM ALGUNS AMBIENTES | falha ao criar subprocesso em alguns ambientes headless |

## Casos científicos acrescentados

- observador em repouso no ZAMO tem `beta=0` inclusive com frame dragging;
- transformação de velocidade é reversível e o lapse tende a 1 no campo distante;
- fluxo Page–Thorne zera na ISCO, permanece positivo fora dela e recupera o limite distante;
- preset EHT rejeita modelos/bandas incompatíveis;
- TDE distingue disrupção e captura direta, e o fallback segue `t^-5/3`;
- chirp de quadrupolo tem amplitude, fase e evolução de frequência coerentes;
- QNM Kerr retorna frequência e amortecimento físicos;
- merger sem série NR permanece em `nr-required`.

## Inspeção WebGL2 integrada

O navegador integrado executou o servidor local para verificação. Foram verificados o boot, o painel de eventos, os quatro materiais de acreção, as combinações válidas e inválidas do modo EHT, o gráfico de waveform, a telemetria e o layout móvel. A combinação incompatível mostra aviso e deixa de se declarar comparação EHT; a compatível exige RIAF/230 GHz.

## Limitação do Firefox headless

Observou-se limitação em alguns ambientes headless do Firefox que impede a execução completa dos testes de render em sandbox. Se encontrar bloqueio, repita os verificadores em um host com suporte a abas/processos de conteúdo.

## Comandos reproduzíveis

```text
npm.cmd run check
npm.cmd test
npm.cmd run check:glsl
npm.cmd run check:render
npm.cmd run check:app
```
