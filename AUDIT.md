# Auditoria técnica, científica, visual e arquitetural

**Projeto:** KERR — simulador de buraco negro

**Data da linha de base:** 2026-08-08

**Escopo:** repositório completo, execução WebGL2, física, render, controles, universo, persistência, exportação, testes, desempenho, acessibilidade e segurança local.
**Regra de precedência aplicada:** este documento foi criado antes de qualquer alteração funcional. Até esta linha de base, nenhum módulo de execução, shader, estilo ou teste foi modificado.

## 1. Resumo executivo

O projeto não é uma animação 2D disfarçada: o núcleo visual integra geodésicas nulas na métrica de Kerr por pixel, em WebGL2, com RK4 e captura de raios no horizonte. A separação entre estado físico em `Float64` no JavaScript e traçado em unidades geométricas no shader é uma base boa e rara em simuladores educacionais locais. As fórmulas fechadas de Kerr, raios característicos, constantes e relações relativísticas isoladas têm boa cobertura numérica.

O principal risco não é uma física central totalmente falsa, mas a diferença entre o significado científico declarado e o significado real de várias camadas:

- a geodésica do fóton é forte, mas a construção do observador/câmera e a conversão da nave para o referencial ZAMO são aproximadas;
- o disco é um modelo fino newtoniano parametrizado dentro de um traçador relativístico, não transferência radiativa GRMHD/Novikov–Thorne;
- marcadores chamados “esfera de fótons/ISCO/ergosfera” não desenham essas superfícies em 3D: colorem raios pelo menor raio atingido;
- a qualidade adaptativa reduz o orçamento de geodésicas sem tornar explícita a perda de fidelidade;
- passos temporais extremos podem violar estabilidade e independência de FPS;
- exportações grandes são ladrilhadas no GPU, mas a imagem final ainda pode exceder memória/limites do navegador;
- a interface desktop é funcional, porém a versão móvel se sobrepõe, textos são muito pequenos e faltam semântica e navegação por teclado;
- a importação/restauração aceita dados sem validação suficiente.

### Conclusão

**Estado global: B-/C+ como simulador educacional híbrido.** A geometria de Kerr e o traçado de luz merecem B; a dinâmica completa do observador e a astrofísica do plasma ficam em C; os jatos, turbulência e parte dos guias são D/E quando interpretados fisicamente. O projeto pode evoluir com segurança sem reescrita total, desde que primeiro torne a fidelidade explícita, proteja estabilidade/memória e pare de rotular aproximações compostas como “EXATO”.

## 2. Evidência coletada na linha de base

- `npm.cmd run verify`:
  - estrutura/sintaxe: **50 módulos e 6 arquivos GLSL aprovados**;
  - testes numéricos: **115 passaram, 0 falharam**;
  - compilação WebGL/GLSL automatizada no Firefox: **timeout aos 90 s**, sem relatório do navegador;
  - por interrupção do pipeline, `rendercheck` e `appcheck` não foram executados nessa tentativa.
- Execução real em `http://127.0.0.1:8080/` pelo navegador integrado:
  - documento e canvas 1280×720 carregados;
  - WebGL renderizando sem erros no console;
  - captura visual mostrou lente, disco, céu e HUD;
  - em aproximadamente 26 FPS, o HUD exibiu orçamento efetivo de cerca de 70 passos, embora o controle permanecesse em 260;
  - viewport 390×844: painel científico de 230 px e painel de controle de 250 px se sobrepuseram, encobrindo conteúdo.
- Segurança automatizada do Codex Security: o processo oficial não chegou a criar a varredura porque o launcher encontrou erro de decodificação `cp1252` no caminho Unicode `Área de Trabalho`. Foi feita revisão estática manual; a limitação da ferramenta não é interpretada como aprovação de segurança.

## 3. Mapa do sistema e dependências

```text
index.html + styles/main.css
        │
        ▼
src/main.js (ciclo de vida, resize, input, captura)
        │
        ├── core/SimulationManager
        │     ├── SettingsManager / SaveSystem / EventBus
        │     ├── TimeManager / PerformanceManager / FloatingOriginSystem
        │     ├── physics/BlackHole / GravitySystem / RelativitySystem
        │     ├── control/SpaceshipController / CameraController
        │     └── universe/UniverseManager / Presets / StellarPhysics
        │
        ├── render/Renderer
        │     ├── RayTracingSystem
        │     │     └── shaders/common + kerr + bodies + main
        │     ├── SkyRenderer → textura HDR/equiretangular do catálogo
        │     ├── PostProcess → exposição, bloom, tonemapping
        │     └── CaptureSystem → render offscreen ladrilhado
        │
        ├── ui/ControlPanel / ScientificHUD / ComparisonMode
        └── audio/AudioSystem

tests/run.mjs ── fórmulas e invariantes em CPU
tools/*.mjs ─── sintaxe, GLSL real, render, aplicação, captura e servidor local
```

### Fluxo de unidades e coordenadas

1. Universo, nave e câmera vivem em metros, segundos e m/s no JavaScript.
2. Perto do buraco negro, posições são convertidas por `r_g = GM/c²`; o shader usa `G = c = M = 1`.
3. O espaço-tempo é descrito em Boyer–Lindquist; a câmera e a cena usam uma incorporação pseudo-cartesiana oblata.
4. Geodésicas de fótons são integradas no shader; geodésicas da nave são integradas no CPU.
5. O render HDR é pós-processado e exibido; captura usa câmera deslocada por ladrilho e recompõe uma imagem final em canvas 2D.

Esse fluxo é coerente, mas não há tipos dimensionais nem contratos que impeçam misturar velocidade coordenada, velocidade local ZAMO e velocidade pseudo-cartesiana.

## 4. Matriz de fidelidade científica A–E

Escala usada: **A** referência profissional/numérica; **B** fisicamente fundamentado; **C** aproximação útil; **D** educacional simplificado; **E** puramente visual.

| Fenômeno | Nota | Implementação atual | Justificativa e limite |
|---|---:|---|---|
| Métrica de Kerr e inversa | A- | CPU analítico, derivadas e testes de identidade | Fórmulas corretas em Boyer–Lindquist; falta comparação independente ampla e tratamento especializado quase-extremo. |
| Geodésicas nulas/lente forte | B+ | Hamiltoniano + RK4 no fragment shader | Traça raios reais e captura no horizonte; orçamento finito, `float32`, jitter e saída fraca aproximada limitam A. |
| Sombra | B | Conjunto de direções capturadas | Conceito correto; valor escalar do HUD é média equatorial/edge-on, não a sombra do observador corrente. |
| Geodésicas massivas em queda livre | B-/C+ | Hamiltoniano Kerr no CPU | Núcleo bom; entrada pelo referencial local e acoplamento de propulsão ainda aproximados. |
| Observador ZAMO, aberração e Doppler | C | base pseudo-cartesiana + SR | A fórmula SR isolada é exata, mas a velocidade fornecida não é uma transformação tetrádica completa junto ao buraco negro. |
| Dilatação temporal | B-/C+ | lapso Kerr + Lorentz | Boa para o caso local assumido; UI mistura grandezas e o observador/câmera pode não corresponder ao referencial anunciado. |
| Órbitas circulares/ISCO/energia | B+ | fórmulas fechadas equatoriais | Fórmulas clássicas corretas; classificação geral de órbita continua newtoniana/heurística. |
| Arraste de referencial | B no Kerr; C em gravidade híbrida | `omega` ZAMO / termo Lense–Thirring | Kerr analítico é sólido; força híbrida é aproximação de campo fraco. |
| Disco fino e temperatura | C | Shakura–Sunyaev newtoniano | Útil como escala; não é Novikov–Thorne completo e não representa o fluxo radiativamente ineficiente de Sgr A*. |
| Transferência radiativa/redshift do disco | C | emissividade volumétrica, `g³`, corpo negro RGB | Captura tendências de beaming/redshift; densidade, caminho óptico e normalização não têm calibração radiativa física. |
| Turbulência e braços do disco | E | ruído procedural | Estética sem previsão física. |
| Jatos | E | geometria/emissividade procedural com beaming qualitativo | Não há MHD, campo magnético, partículas ou conservação; deve permanecer explicitamente visual. |
| Estrelas e fotometria | C | catálogo + corpo negro/fluxo aparente | Temperaturas e magnitudes são plausíveis; tamanho do sprite também varia com fluxo e altera energia integrada. |
| Planetas e luas | C/D | Kepler de dois corpos, materiais procedurais | Órbitas úteis; sem N-corpos, marés orbitais, precessões consistentes ou efemérides. |
| Estrela de nêutrons/anã branca | D | corpo visual + propriedades escalares | Não há estrutura relativística, EOS, magnetosfera ou evolução. |
| Marés/espaguetificação | C | Schwarzschild radial | Boa estimativa de ordem de grandeza; não tensor de maré Kerr completo e não deforma objetos. |
| TDE | — | ausente | Não existe estrela deformável, debris, fallback nem circularização. |
| Fusão de buracos negros | — | ausente | Não há binário dinâmico, horizontes aparentes nem relatividade numérica/EOB. |
| Ondas gravitacionais/ringdown | — | ausente | Não há geração de waveform nem modos quasi-normais. |
| Universo distante/céu | C/D | catálogo e galáxia analítica | Contexto visual útil; não cosmologia, catálogo completo ou propagação temporal. |
| Áudio | E | síntese procedural | Feedback de interface/nave, sem significado científico. |

## 5. Problemas prioritários

### BH-001 — Rótulo “EXATO” abrange uma cadeia de referencial aproximada

- **Severidade:** ALTA
- **Arquivos afetados:** `src/control/SpaceshipController.js`, `src/physics/KerrGeodesic.js`, `src/render/RayTracingSystem.js`, `src/render/shaders/main.glsl.js`, `src/render/shaders/kerr.glsl.js`, `src/ui/ScientificHUD.js`, `README.md`
- **Mecanismo:** velocidade coordenada pseudo-cartesiana é projetada em uma base normalizada e reutilizada como velocidade local; a aberração SR ocorre antes/de forma separada da construção completa de um tetrad ZAMO.
- **Causa raiz real:** não existe um tipo/objeto de estado do observador que carregue explicitamente tetrad, lapso, `omega`, velocidade local e velocidade coordenada com transformações inversas verificadas.
- **Impacto:** próximo ao horizonte, Doppler, aberração, tempo próprio e entrada da geodésica massiva podem discordar do observador físico anunciado; o selo “EXATO” induz confiança excessiva.
- **Recomendação:** introduzir `ObserverFrame`/tetrad ZAMO no CPU e shader, com testes de ida/volta e limites Schwarzschild/distante; até isso, classificar a cadeia como B/C e exibir a limitação no HUD.
- **Custo / risco / prioridade:** alto / alto / **P0 científico**.

### BH-002 — Integração temporal deixa de ser estável em escalas extremas

- **Severidade:** CRÍTICA
- **Arquivos afetados:** `src/core/TimeManager.js`, `src/core/SimulationManager.js`, `src/control/SpaceshipController.js`, `src/core/PerformanceManager.js`
- **Mecanismo:** `dt` real é limitado, mas depois multiplicado por até `1e12`; o número necessário de subpassos é calculado e então truncado em 24, deixando cada passo arbitrariamente grande.
- **Causa raiz real:** a política de desempenho governa o integrador sem um teto físico de avanço por quadro, backlog ou modo analítico seguro.
- **Impacto:** resultados dependem de FPS, nave pode atravessar regiões críticas, cruzar horizonte ou mudar energia sem resolução temporal suficiente; controles podem parecer instáveis.
- **Recomendação:** separar tempo solicitado de tempo efetivamente integrado, impor passo físico máximo, manter acumulador/backlog limitado e mostrar “simulação atrasada”; proibir aceleração extrema durante dinâmica GR ativa ou usar propagação analítica quando aplicável.
- **Custo / risco / prioridade:** médio / médio / **P0**.

### BH-003 — Qualidade adaptativa reduz fidelidade física silenciosamente

- **Severidade:** ALTA
- **Arquivos afetados:** `src/core/PerformanceManager.js`, `src/render/RayTracingSystem.js`, `src/ui/ScientificHUD.js`, `src/ui/ControlPanel.js`
- **Mecanismo:** baixa resolução e orçamento de integração para recuperar FPS, enquanto o controle continua exibindo o valor configurado e o rodapé mantém “EXATO”.
- **Causa raiz real:** resolução visual e orçamento científico pertencem à mesma malha adaptativa e não há perfil de erro ou piso de fidelidade.
- **Impacto:** borda da sombra, anéis de ordem superior e disco podem mudar entre máquinas/quadros sem rastreabilidade; comparação científica perde reprodutibilidade.
- **Recomendação:** adaptar resolução primeiro; manter piso de passos no modo científico; exibir passos/escala efetivos, estado degradado e estimativa de erro; congelar adaptação em captura/comparação.
- **Custo / risco / prioridade:** médio / baixo / **P0**.

### BH-004 — Disco anunciado de forma mais física do que o modelo suporta

- **Severidade:** ALTA
- **Arquivos afetados:** `src/physics/BlackHole.js`, `src/render/shaders/kerr.glsl.js`, `src/ui/ScientificHUD.js`, `src/universe/Presets.js`, `README.md`
- **Mecanismo:** temperatura Shakura–Sunyaev newtoniana e órbita circular equatorial são estendidas a um volume com densidade/turbulência arbitrárias; a intensidade usa normalização própria e `g³` sem integração física de profundidade óptica.
- **Causa raiz real:** o renderer combina um traçador relativístico com um modelo emissivo artístico, mas o vocabulário não separa geometria do espaço-tempo, cinemática do emissor e radiometria.
- **Impacto:** cores, luminosidade, espessura e aparência de Sgr A*/M87* podem ser confundidas com predição observacional; RIAF é representado como disco fino brilhante.
- **Recomendação:** declarar camadas de fidelidade separadas; manter o modelo atual como “disco fino educacional”; oferecer um perfil RIAF fenomenológico distinto; a longo prazo, implementar Novikov–Thorne/Page–Thorne e transferência covariante calibrada.
- **Custo / risco / prioridade:** documentação/rotulagem baixo; modelo NT/transferência alto / médio / **P0 de honestidade, P2 de física**.

### BH-005 — Marcadores não representam as superfícies que seus nomes indicam

- **Severidade:** ALTA
- **Arquivos afetados:** `src/render/shaders/kerr.glsl.js`, `src/core/SettingsManager.js`, `src/ui/ControlPanel.js`, `README.md`
- **Mecanismo:** o shader colore um raio se seu `minR` cruza valores escalares equatoriais de órbita de fóton, ISCO ou ergosfera.
- **Causa raiz real:** uma ferramenta de diagnóstico de caminho óptico foi exposta como geometria física 3D.
- **Impacto:** ensina incorretamente que Kerr possui uma única “esfera de fótons” e uma ergosfera esférica; ISCO é órbita material equatorial, não superfície luminosa.
- **Recomendação:** renomear para “guias de raio mínimo”; rotular como educacional/visual; se forem desejadas superfícies, desenhar horizonte e ergosuperfície `r(θ)` separadamente e descrever a região de fótons de Kerr.
- **Custo / risco / prioridade:** baixo / baixo / **P0**.

### BH-006 — Métricas científicas do HUD usam geometria fixa ou simplificada

- **Severidade:** MÉDIA
- **Arquivos afetados:** `src/physics/BlackHole.js`, `src/ui/ScientificHUD.js`, `src/ui/ComparisonMode.js`
- **Mecanismo:** raio de sombra usa valor médio edge-on; “esfera de fótons” mostra raio equatorial prógrado; gravidade hover/marés usam aproximações Schwarzschild; comparação declara números exatos.
- **Causa raiz real:** propriedades escalares do objeto são usadas onde a grandeza depende de inclinação, latitude, direção ou observador.
- **Impacto:** comparação com EHT e interpretação educacional incorretas para spin/inclinação altos.
- **Recomendação:** incluir argumentos geométricos, unidade e nível de fidelidade em cada métrica; exibir `r_ph,pro`, `r_ph,retro`; calcular contorno/sombra para inclinação do observador ou rotular a referência edge-on.
- **Custo / risco / prioridade:** médio / baixo / **P1**.

### BH-007 — Importação e restauração ignoram validação do schema

- **Severidade:** ALTA
- **Arquivos afetados:** `src/core/SettingsManager.js`, `src/core/SaveSystem.js`, `src/main.js`
- **Mecanismo:** `fromJSON` atribui valores diretamente em vez de passar por coerção, opções, finitude e limites de `set`; vetores/tempos restaurados também são confiados.
- **Causa raiz real:** serialização e API interativa seguem caminhos de validação diferentes.
- **Impacto:** JSON/localStorage inválido pode inserir `NaN`, tipos errados, dimensões enormes ou estado inconsistente, travando render/captura.
- **Recomendação:** uma única função de validação por campo; aceitar somente chaves conhecidas; `Number.isFinite`; validar vetores, versões e limites; restaurar de modo transacional com relatório de campos rejeitados.
- **Custo / risco / prioridade:** baixo / baixo / **P0 segurança/robustez**.

### BH-008 — Captura extrema ainda pode esgotar memória do navegador

- **Severidade:** ALTA
- **Arquivos afetados:** `src/render/CaptureSystem.js`, `src/main.js`, `src/core/SettingsManager.js`, `index.html`
- **Mecanismo:** render é ladrilhado, mas o canvas final e o blob são monolíticos; 15360×8640 RGBA exige cerca de 506 MiB só para pixels, fora cópias e supersampling.
- **Causa raiz real:** “tile-safe” foi tratado como “memory-safe”; não há orçamento de RAM, limite de canvas, `MAX_TEXTURE_SIZE`, cancelamento ou tratamento de perda de contexto.
- **Impacto:** aba pode congelar/fechar; captura pode falhar no fim após minutos de trabalho; dispositivos móveis são especialmente vulneráveis.
- **Recomendação:** pré-voo com bytes estimados, limites do navegador/GPU, orçamento conservador e confirmação; preset 5K 5120×2880; cancelamento; liberar recursos em `finally`; exportação por streaming/encoder quando disponível.
- **Custo / risco / prioridade:** médio / médio / **P0**.

### BH-009 — Estimativa de captura e controle de dimensões não correspondem ao executor

- **Severidade:** MÉDIA
- **Arquivos afetados:** `src/main.js`, `src/render/CaptureSystem.js`, `src/core/SettingsManager.js`, `index.html`
- **Mecanismo:** estimativa usa ladrilhos de 1024, executor usa outra fórmula; largura/altura são sliders sem entrada numérica precisa; falta preset 5K 16:9.
- **Causa raiz real:** metadados da UI duplicam lógica do backend de captura.
- **Impacto:** tempo/quantidade de ladrilhos incorretos e fluxo ruim para resolução customizada.
- **Recomendação:** exportar uma função única `planCapture`; UI consome o plano real; adicionar inputs numéricos e presets solicitados.
- **Custo / risco / prioridade:** baixo / baixo / **P1**.

### BH-010 — Escala de resolução manual é sobrescrita pelo preset

- **Severidade:** MÉDIA
- **Arquivos afetados:** `src/main.js`, `src/core/PerformanceManager.js`, `src/core/SettingsManager.js`, `src/ui/ControlPanel.js`
- **Mecanismo:** alterar `render.resolutionScale` solicita resize, mas `_resize()` recalcula o valor pelo teto do preset e grava de volta.
- **Causa raiz real:** a mesma configuração representa intenção do usuário e resultado calculado do preset.
- **Impacto:** controle aparentemente funcional não tem efeito persistente; diagnóstico de qualidade fica confuso.
- **Recomendação:** separar `userResolutionScale`, `presetCeilingScale` e `effectiveResolutionScale`; nunca escrever estado efetivo sobre intenção do usuário.
- **Custo / risco / prioridade:** baixo / baixo / **P1**.

### BH-011 — Interface móvel sobreposta e acessibilidade insuficiente

- **Severidade:** ALTA
- **Arquivos afetados:** `index.html`, `styles/main.css`, `src/ui/ControlPanel.js`, `src/ui/ScientificHUD.js`
- **Mecanismo:** painéis absolutos mantêm larguras 230/250 px em 390 px; body bloqueia scroll/zoom; vários alvos são `div` clicáveis; tabs/collapses não expõem estados ARIA; textos de 9–10,5 px; alertas piscam sem `prefers-reduced-motion`.
- **Causa raiz real:** layout foi desenhado para desktop/canvas e responsividade foi adicionada sem uma política de exclusão/empilhamento dos painéis.
- **Impacto:** controles e leituras ficam ocultos; uso por teclado/leitor de tela é incompleto; baixa legibilidade; falha prática em celular.
- **Recomendação:** controles semânticos, tabs ARIA, foco visível, live regions; permitir zoom; em largura estreita mostrar um painel por vez em gaveta/folha; tipografia mínima legível e redução de movimento.
- **Custo / risco / prioridade:** médio / baixo / **P0 UX**.

### BH-012 — Câmera “orbital” não é uma órbita física

- **Severidade:** MÉDIA
- **Arquivos afetados:** `src/control/CameraController.js`, `src/control/CameraPresets.js`, `src/ui/ScientificHUD.js`, `README.md`
- **Mecanismo:** câmera é posicionada e apontada para o alvo, mas a velocidade/posição não evoluem como uma geodésica circular nem há aceleração de hover correspondente.
- **Causa raiz real:** modo de apresentação e observador físico usam a mesma terminologia.
- **Impacto:** dilatação, Doppler e “gravidade local” podem ser associados a uma trajetória inexistente.
- **Recomendação:** separar “câmera cinematográfica ancorada” de “observador físico”; para órbita científica, usar estado geodésico consistente e mostrar parâmetros/conservados.
- **Custo / risco / prioridade:** médio / médio / **P1**.

### BH-013 — Fotometria estelar não conserva a razão de fluxo anunciada

- **Severidade:** MÉDIA
- **Arquivos afetados:** `src/render/SkyRenderer.js`, `src/universe/StarCatalog.js`, `src/render/shaders/sky.glsl.js`, `README.md`
- **Mecanismo:** fluxo altera intensidade e também área/tamanho do sprite; energia integrada cresce por duas vias.
- **Causa raiz real:** otimização de visibilidade de estrelas brilhantes foi misturada com fotometria.
- **Impacto:** relações de magnitude não são cientificamente comparáveis; céu pode saturar/biasar autoexposição.
- **Recomendação:** normalizar kernel do sprite para energia unitária e aplicar fluxo uma vez; separar tamanho aparente visual como opção E.
- **Custo / risco / prioridade:** médio / baixo / **P2**.

### BH-014 — Jitter de integração pode introduzir cintilação temporal

- **Severidade:** MÉDIA
- **Arquivos afetados:** `src/render/shaders/kerr.glsl.js`, `src/render/RayTracingSystem.js`, `src/render/PostProcess.js`
- **Mecanismo:** primeiro passo varia com `uFrame`, mas não há acumulação temporal/reprojeção; o resultado muda quadro a quadro.
- **Causa raiz real:** técnica de anti-banding espacial foi aplicada como ruído temporal sem filtro temporal.
- **Impacto:** cintilação de bordas finas/anéis e capturas não determinísticas.
- **Recomendação:** hash estável por pixel no modo científico/captura; jitter temporal somente com TAA/acumulação e teste de variância.
- **Custo / risco / prioridade:** baixo-médio / baixo / **P1**.

### BH-015 — Modos configuráveis permitem estados fisicamente inválidos sem aviso forte

- **Severidade:** MÉDIA
- **Arquivos afetados:** `src/core/SettingsManager.js`, `src/control/SpaceshipController.js`, `src/ui/ControlPanel.js`, `src/ui/ScientificHUD.js`
- **Mecanismo:** limite de `c` pode ser desativado e “intensidade da relatividade” escala apenas parte dos efeitos do observador.
- **Causa raiz real:** controles pedagógicos/cinematográficos convivem com modo científico sem fronteira de validade.
- **Impacto:** usuário pode produzir estado superluminal ou combinação inconsistente ainda rotulada como física.
- **Recomendação:** perfis globais exclusivos; qualquer desvio ativa faixa “MODO NÃO FÍSICO”; renomear intensidade para o efeito realmente alterado; impedir exportação “científica” sem manifesto de configurações.
- **Custo / risco / prioridade:** baixo / baixo / **P1**.

### BH-016 — Servidor local e superfície global têm endurecimento básico ausente

- **Severidade:** MÉDIA
- **Arquivos afetados:** `tools/serve.mjs`, demais servidores em `tools/*.mjs`, `src/main.js`, `index.html`
- **Mecanismo:** servidor pode escutar além de loopback, usa `decodeURIComponent` sem proteção e contenção por `startsWith`; não envia CSP/cabeçalhos; aplicação inteira fica em `window.KERR`.
- **Causa raiz real:** ferramentas de desenvolvimento foram tratadas como ambiente confiável e passaram a integrar o fluxo normal.
- **Impacto:** URL malformada derruba o servidor; validação de caminho é frágil; possível exposição na LAN; superfície desnecessária para scripts na página. Não foram encontrados segredos, dependências externas ou XSS explorável direto.
- **Recomendação:** bind explícito em `127.0.0.1`, parse seguro, `path.relative` para contenção, cabeçalhos básicos; expor apenas diagnóstico congelado quando `?debug=1`.
- **Custo / risco / prioridade:** baixo / baixo / **P1 segurança**.

### BH-017 — Pipeline automatizado WebGL é frágil no Windows

- **Severidade:** ALTA
- **Arquivos afetados:** `tools/glslcheck.mjs`, `tools/rendercheck.mjs`, `tools/appcheck.mjs`, `tools/capturediag.mjs`, `package.json`
- **Mecanismo:** harness Firefox não devolveu relatório no prazo; servidores/URLs e descoberta/processo do browser são duplicados; `npm` no PowerShell ainda depende da política local (`npm.cmd` funciona).
- **Causa raiz real:** cada verificador implementa seu próprio servidor e ciclo de vida do navegador, sem diagnóstico de handshake, porta ou stdout.
- **Impacto:** mudanças GLSL podem entrar sem verificação automática; `verify` não oferece resultado final confiável na máquina alvo.
- **Recomendação:** extrair harness comum, usar loopback explícito, endpoint de saúde, timeout com logs/processo, portas dinâmicas e encerramento robusto; documentar `npm.cmd` no Windows.
- **Custo / risco / prioridade:** médio / baixo / **P0 engenharia**.

### BH-018 — Testes são numerosos, mas pouco independentes nas fronteiras mais arriscadas

- **Severidade:** MÉDIA
- **Arquivos afetados:** `tests/run.mjs`, `tools/rendercheck.mjs`, `tools/appcheck.mjs`
- **Mecanismo:** várias verificações repetem a mesma expressão ou validam funções isoladas; faltam testes metamórficos/de referência para transformações de observador, FPS, importação, memória e inclinação.
- **Causa raiz real:** cobertura cresceu por fórmulas conhecidas, não por matriz de riscos do sistema integrado.
- **Impacto:** 115/115 pode transmitir segurança maior que a cobertura real.
- **Recomendação:** fixtures de literatura, conservação Hamiltoniana em trajetórias diversas, ida/volta ZAMO, invariância com `dt`, fuzz de schema, teste de captura pré-voo e snapshots de contorno da sombra por inclinação.
- **Custo / risco / prioridade:** médio / baixo / **P1**.

### BH-019 — Funcionalidades presentes no estado, mas incompletas na interface

- **Severidade:** BAIXA
- **Arquivos afetados:** `src/core/SaveSystem.js`, `src/audio/AudioSystem.js`, `src/core/SettingsManager.js`, `src/ui/ControlPanel.js`
- **Mecanismo:** `importFile()` existe sem fluxo visível de importação; `audio.vacuumSilence` está configurado mas não governa o comportamento; nomenclaturas de qualidade 2K/4K/8K parecem resolução real embora sejam tetos em telas menores.
- **Causa raiz real:** schema e implementação evoluíram sem auditoria de alcance de cada chave.
- **Impacto:** controles mortos ou promessas incompletas; dívida de manutenção.
- **Recomendação:** teste de uso para cada setting; remover ou completar; declarar preset como orçamento/teto, não resolução garantida.
- **Custo / risco / prioridade:** baixo / baixo / **P2**.

### BH-020 — TDE, fusão e ondas gravitacionais não existem no projeto

- **Severidade:** INFORMATIVA (lacuna de escopo, não bug)
- **Arquivos afetados:** nenhum módulo correspondente
- **Mecanismo:** inexistente.
- **Causa raiz real:** o projeto é um simulador de um buraco negro estacionário com universo cenográfico, não uma plataforma de hidrodinâmica/relatividade numérica.
- **Impacto:** qualquer expectativa de estrela sendo rompida, dois horizontes fundindo ou waveform/ringdown não pode ser atendida pela arquitetura atual.
- **Recomendação:** não simular visualmente e chamar de físico. Se entrar no roadmap: TDE primeiro como modelo orbital + partículas classificadas D/C; inspiral via PN/EOB; merger somente com dados pré-computados de relatividade numérica; ringdown por QNMs calibrados.
- **Custo / risco / prioridade:** muito alto / muito alto / **fora do P0–P2 atual**.

## 6. Revisão por domínio solicitado

### 6.1 Física e matemática

- Constantes estão centralizadas; os testes cobrem valores derivados. Deve-se registrar versão CODATA/IAU e incerteza de `G`.
- `KerrMetric` é o módulo cientificamente mais forte; sinal, inversa e derivadas têm testes.
- `GravitySystem` híbrido e `classifyOrbit` são deliberadamente de campo fraco/heurísticos e não devem compartilhar o mesmo selo da geodésica Kerr.
- `properAccelToCoordAccel` precisa definir com precisão em qual referencial a aceleração própria vetorial é dada; “exato” sem essa definição é ambíguo.
- Quase extremal (`a*=0,999`) exige testes de condicionamento, aproximação ao horizonte e passo; `float32` no shader limita precisão.

### 6.2 Buraco negro e relatividade geral

- Horizonte, ergosfera equatorial, ISCO, energia e frequência de horizonte seguem relações clássicas.
- A ergosfera real depende de `θ`; a região de fótons de Kerr não é uma esfera única.
- O traçado termina por horizonte/capture, não por esfera preta artificial.
- O observador é o elo mais fraco: uma fórmula SR correta aplicada ao vetor/referencial errado não torna a cadeia exata.

### 6.3 Disco de acreção

- O projeto já admite parte das aproximações em comentários, mas a UI resume demais.
- Sgr A* tem perfil observacional de fluxo quente, tênue e variável; o disco fino é uma visualização didática, não réplica EHT.
- Temperatura de corpo negro é convertida em RGB de tela, não espectro integrado por banda/instrumento.
- Autoexposição e normalização impedem comparar luminosidade visual entre presets sem metadados.

### 6.4 Jatos

- São explicitamente visuais no shader, o que é correto como política.
- O preset M87* pode sugerir validação física indevida; legenda deve dizer que comprimento, abertura, potência e variabilidade não são preditivos.

### 6.5 Estrelas, planetas e universo

- Presets fornecem contexto e escalas úteis.
- As órbitas de dois corpos são independentes; não há backreaction, estabilidade N-corpos ou evolução estelar dinâmica.
- Objetos compactos são representações de cena; propriedades científicas precisam de rótulo por grandeza.

### 6.6 TDE

- Ausente. Maré escalar não equivale a deformação, ruptura, debris ou curva de fallback.

### 6.7 Fusões e ondas gravitacionais

- Ausentes. Nenhuma alegação atual deveria sugerir suporte.

### 6.8 Renderização

- Pipeline HDR, bloom e tonemapping são bem separados.
- Parâmetros visuais estão expostos; faltam limites/indicações do que altera mensurabilidade.
- Jitter temporal sem acumulação prejudica estabilidade.
- Marcadores precisam ser renomeados e/ou refeitos geometricamente.

### 6.9 Performance e escalabilidade

- O custo dominante é `pixels × passos de geodésica`; 4K/8K em tempo real não é garantido.
- Presets são tetos de resolução e orçamentos, não classes universais de hardware.
- Falta consulta/telemetria de memória, tempo GPU e limites de canvas.
- Qualidade física e qualidade estética precisam de controles adaptativos independentes.

### 6.10 UI/UX

- Desktop: denso, mas navegável e coerente com estética de instrumento.
- Mobile: bloqueado por sobreposição real dos painéis.
- Acessibilidade: canvas nomeado e botões principais existem; tabs, cards, colapsos, foco, zoom e live feedback ainda são insuficientes.

### 6.11 Exportação

- Ladrilhamento e supersampling são uma boa base.
- Nomeação incremental e múltiplos formatos funcionam conceitualmente.
- Memória final, cancelamento e diagnóstico de capacidade são P0.

### 6.12 Segurança e robustez

- Sem dependências NPM e sem rede externa: superfície de supply chain pequena.
- Não foram encontrados segredos ou entrada remota chegando a `innerHTML` de forma explorável; usos atuais são dados internos/presets.
- Risco principal é disponibilidade/local: JSON inválido, dimensões grandes e servidor dev frágil.

### 6.13 Código e arquitetura

- Responsabilidades principais estão separadas; não é necessária reescrita total.
- `SimulationManager`, `ControlPanel`, `SpaceshipController` e shader Kerr concentram acoplamentos e merecem contratos menores.
- Falta uma camada explícita de “modelo/fidelidade” consumida por física, UI, testes e exportação.

### 6.14 Testes

- Boa quantidade e velocidade em CPU.
- O pipeline de browser precisa voltar a ser confiável antes de mudanças profundas de shader.
- Novos testes devem priorizar fronteiras e invariantes, não apenas repetir fórmulas.

### 6.15 Documentação

- README existente é detalhado e incomum positivamente.
- Deve substituir absolutos como “EXATO” por validade, referencial, erro e condições.
- Arquivos separados de arquitetura, física, render, desempenho e exportação reduzirão o README e facilitarão auditoria.

## 7. Referências primárias usadas na auditoria

1. Bardeen, Press & Teukolsky (1972), *Rotating Black Holes: Locally Nonrotating Frames, Energy Extraction, and Scalar Synchrotron Radiation*: https://adsabs.harvard.edu/pdf/1972ApJ...178..347B
2. Shakura & Sunyaev (1973), *Black holes in binary systems. Observational appearance*: https://ui.adsabs.harvard.edu/abs/1973A%26A....24..337S/abstract
3. EHT Collaboration (2019), *First M87 Event Horizon Telescope Results VI — The Shadow and Mass*: https://arxiv.org/abs/1906.11243
4. EHT Collaboration (2023), *First Sagittarius A* Results I — The Shadow*: https://arxiv.org/abs/2311.08680
5. EHT Collaboration (2023), *First Sagittarius A* Results V — Astrophysical Models*: https://arxiv.org/abs/2311.09478
6. EHT Collaboration (2023), *First Sagittarius A* Results VI — Testing the Metric*: https://arxiv.org/abs/2311.09484
7. LIGO Scientific Collaboration, definição operacional de inspiral–merger–ringdown: https://ligo.org/science-summaries/O2TGR/
8. IAU 2015 Resolution B3, constantes solares nominais: https://www.iau.org/common/Uploaded%20files/IAUGA2015-Resolution-B3-recommended-nominal-conversion.pdf
9. NIST/CODATA, constantes fundamentais: https://physics.nist.gov/cuu/Constants/
10. Pu et al. (2016), *Odyssey: GPU-Based General-Relativistic Radiative Transfer in Kerr Spacetime*: https://arxiv.org/abs/1601.02063
11. Stone et al. (2018), *Stellar Tidal Disruption Events in General Relativity*: https://arxiv.org/abs/1801.10180

## 8. Plano de implementação faseado

### Fase 0 — Linha de base e honestidade científica

1. Preservar este relatório e registrar resultados de teste.
2. Corrigir rótulos: fenômeno, referencial, domínio e aproximação.
3. Renomear marcadores para guias educacionais de raio mínimo.
4. Exibir parâmetros efetivos e estado degradado.

**Critério de saída:** nenhuma aproximação composta aparece como “EXATO” sem condições visíveis.

### Fase 1 — Robustez, segurança e UX bloqueante

1. Validar importação/restauração transacionalmente.
2. Estabilizar avanço temporal e indicar backlog.
3. Pré-voo de captura, preset 5K, dimensões numéricas e cancelamento básico.
4. Separar escalas de resolução solicitada/efetiva.
5. Corrigir layout móvel, semântica, foco, zoom, live regions e movimento reduzido.
6. Endurecer servidor local.

**Critério de saída:** entradas inválidas não quebram o app; celular não sobrepõe painéis; captura recusa planos inseguros antes de alocar; FPS não muda a trajetória além da tolerância.

### Fase 2 — Validação e engenharia de render

1. Consolidar harness WebGL e restaurar `verify` completo.
2. Tornar jitter determinístico no modo científico/captura.
3. Testar contorno de sombra por spin/inclinação e conservação Hamiltoniana.
4. Criar perfis LOW/MEDIUM/HIGH/ULTRA/CINEMATIC como orçamentos explícitos, com piso científico.
5. Telemetria de tempo GPU, memória estimada e limites.

**Critério de saída:** shader compila em browser real de forma repetível; imagens científicas são determinísticas e acompanhadas de manifesto.

### Fase 3 — Observador e dinâmica relativística

1. Implementar tetrad ZAMO explícito e transformações coordenada↔local.
2. Unificar câmera científica e nave no mesmo contrato de observador.
3. Testar limites assintótico, Schwarzschild, equatorial e quase-extremo.
4. Revisar aceleração própria e acoplamento do empuxo.

**Critério de saída:** ida/volta preserva velocidade na tolerância; `u·u=-1`; resultados de aberração/redshift concordam com casos de referência.

### Fase 4 — Astrofísica do disco

1. Separar preset disco fino, RIAF e visual cinematográfico.
2. Implementar Novikov–Thorne/Page–Thorne para fluxo equatorial.
3. Integrar transferência radiativa covariante com emissividade/opacidade documentadas.
4. Oferecer bandas/instrumentos e comparação EHT somente com modelos compatíveis.

**Critério de saída:** intensidade possui unidades/normalização definida; hipóteses e domínio aparecem na UI/exportação.

### Fase 5 — Novas simulações, somente se autorizadas

1. TDE educacional por partículas e critério de maré, claramente C/D.
2. Inspiral PN/EOB e waveform validado.
3. Merger por dados pré-computados de relatividade numérica, não por efeito procedural.
4. Ringdown por modos quasi-normais Kerr calibrados.

**Critério de saída:** cada modo tem referência, erro, testes e não compartilha nomenclatura com relatividade numérica plena se não a implementar.

## 9. Execução autorizada das fases 2–5

Em 2026-08-08 o usuário autorizou explicitamente todas as fases. Foram aplicados: harness WebGL comum, jitter científico determinístico, cinco orçamentos de qualidade e telemetria GPU; transformações coordenada↔ZAMO bidirecionais compartilhadas por câmera, nave e trajetórias; modelos thin/Novikov–Thorne/RIAF/cinematic separados; solução formal de transferência por célula e gate EHT; TDE balístico, inspiral quadrupolar e ringdown QNM.

O merger permanece, por desenho, no estado `nr-required` até que uma série de relatividade numérica com procedência seja fornecida. Isso cumpre a fase sem substituir dados NR por um efeito procedural. As notas finais e limitações estão em [VALIDATION.md](VALIDATION.md), [PHYSICS.md](PHYSICS.md) e [SIMULATIONS.md](SIMULATIONS.md).
