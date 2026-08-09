# KERR — simulador relativístico de buraco negro

Simulador 3D de buraco negro de **Kerr** com ray tracing de geodésicas nulas em
tempo real, lente gravitacional, observador ZAMO explícito, quatro modelos de
acreção e módulos educacionais de TDE e ondas gravitacionais.

Sem dependências externas: **WebGL2 puro + ES modules**. Nenhum `node_modules`,
nenhum framework, nenhum arquivo de textura ou áudio.

![Sagittarius A*](docs/01-sagittarius.png)

> Sagittarius A* visto quase no plano do disco. A assimetria não é enfeite: o
> lado esquerdo se afasta (redshift) e o direito se aproxima (blueshift +
> *beaming*). O disco continua visível **acima e abaixo** da sombra porque a
> luz da parte de trás é curvada por cima e por baixo do buraco negro.

<table>
<tr>
<td width="50%"><img src="docs/02-kerr-extremo.png" alt="Kerr quase extremo"></td>
<td width="50%"><img src="docs/05-lente.png" alt="Lente gravitacional"></td>
</tr>
<tr>
<td>Kerr quase extremo (a* = 0,999). A sombra deixa de ser circular: o arraste
de referencial a achata de um lado só.</td>
<td>Lente gravitacional pura, sem disco. O céu inteiro se comprime em arcos —
são as mesmas estrelas aparecendo várias vezes.</td>
</tr>
<tr>
<td><img src="docs/04-polar.png" alt="Vista polar"></td>
<td><img src="docs/06-educacional.png" alt="Modo educacional"></td>
</tr>
<tr>
<td>Vista ao longo do eixo de rotação: o disco aparece inteiro e o anel de
fótons fica bem definido.</td>
<td>Modo educacional: falsa cor revelando a estrutura de temperatura, mais
guias educacionais de raio mínimo para órbita de fóton, ISCO e ergosfera.</td>
</tr>
</table>

*Todas as imagens saem do próprio simulador, pelo mesmo pipeline de exportação
que o botão CAPTURAR usa (`node tools/showcase.mjs`). Não há retoque.*

```bash
npm start                # http://127.0.0.1:8080
npm run verify           # roda as cinco camadas de verificação abaixo
```

| Comando | O que faz |
|---|---|
| `npm run check` | sintaxe dos módulos + balanceamento dos blocos GLSL |
| `npm test` | 156 verificações de física, invariantes e robustez |
| `npm run check:glsl` | compila todos os shaders num driver WebGL2 real |
| `npm run check:render` | **mede a imagem renderizada** contra a teoria |
| `npm run check:app` | sobe o `index.html` inteiro e exercita a interface |

As três últimas abrem um Firefox headless. Imagens ficam em `tools/out/`.

> ES modules exigem HTTP. Abrir `index.html` por `file://` **não funciona**.

Documentação técnica: [auditoria](AUDIT.md) · [arquitetura](ARCHITECTURE.md) ·
[física](PHYSICS.md) · [render](RENDERING.md) · [performance](PERFORMANCE.md) ·
[exportação](EXPORT.md) · [simulações](SIMULATIONS.md) ·
[validação desta intervenção](VALIDATION.md) · [contribuição](CONTRIBUTING.md).

---

## O que é fundamentado, aproximado ou visual

Este é o compromisso central do projeto. Cada controle da interface exibe seu
rótulo (`FUND.` / `APROX` / `VISUAL`), e o rodapé mostra permanentemente o
regime de fidelidade em uso.

`FUND.` não significa erro numérico zero nem valida a cadeia completa. A auditoria
classifica cada fenômeno de **A a E** e documenta referencial e domínio de validade
em [AUDIT.md](AUDIT.md). Em particular, o traçado de luz Kerr e a transformação
ZAMO são categoria B; materiais, transferência e transientes variam de B a E.

### FUND. — equação física correta, com domínio e erro documentados

| O quê | Onde | Verificação |
|---|---|---|
| Métrica de Kerr em Boyer-Lindquist | `physics/KerrMetric.js` | `g^{μν} g_{νρ} = δ` a 1e-10 |
| Derivadas analíticas de `g^{μν}` | idem | batem com diferenças finitas a 1e-9 |
| Equações de Hamilton das geodésicas | `physics/KerrGeodesic.js`, `shaders/kerr.glsl.js` | H e constante de Carter conservados a 1e-6 |
| Horizonte, ergosfera, esfera de fótons, ISCO, órbita marginalmente ligada | `KerrMetric.js` | valores de Bardeen–Press–Teukolsky (1972) |
| Contorno da sombra (Chandrasekhar) | `shadowOutline` | círculo `3√3 r_g` em a=0; assimetria de Kerr |
| Parâmetro de impacto crítico `ξ(r_ph)` | `criticalImpactParameter` | bate com o traçado numérico a 3e-4 |
| Deflexão da luz | integrador | converge para `4GM/c²b` no campo fraco (erro 0,1% em b=1500) |
| Redshift `g` de matéria em órbita circular | `redshiftFactor` | inclui gravitacional + Doppler + arraste, num número só |
| Beaming relativístico | `I ∝ g³ dλ` | derivação abaixo |
| Blueshift gravitacional do céu | `1/E` por raio | exato: E é constante de movimento |
| Aberração e Doppler isolados | `RelativitySystem` | fórmulas de relatividade restrita; acoplamento ao referencial ZAMO é aproximado |
| Dilatação temporal (estática, ZAMO, orbital) | `BlackHole` | `√(1-r_s/r)`, lapso ZAMO, `√(1-3M/r)` na ISCO |
| Maré radial em Schwarzschild | `tidalStretch` | `2GMΔr/r³`, autovalor exato do tensor de maré |
| Limite `\|v\| < c` sob empuxo arbitrário | `properAccelToCoordAccel` | testado com 2×10⁸ s de aceleração contínua |
| Kepler de dois corpos | `OrbitalElements` | ida e volta estado↔elementos a 1e-6 |
| Precessão relativística do periélio | `relativisticPrecession` | 42,98″/século para Mercúrio |
| Eficiência do disco (Novikov–Thorne) | `diskEfficiency` | 5,72% em a=0; 32,1% em a=0,998 |
| Coordenadas galácticas J2000 | `StarCatalog` | centro galáctico → (l,b) = (0,0) |

### APROX — aproximação matemática documentada

- **Perfil de temperatura do disco**: Shakura–Sunyaev newtoniano,
  `σT⁴ = 3GMṀ(1-√(r_in/r))/8πr³`. O tratamento relativístico completo
  (Novikov–Thorne) adiciona fatores de ordem unitária dependentes de `a*`.
  O expoente `T ∝ r^{-3/4}` e a escala `T ∝ M^{-1/4}` estão corretos.
- **Perfil de emissividade** (`disk.emisSlope`): brilho superficial `∝ r^{-p}`.
  `p = 3` é o disco fino; `p ≈ 1,6` representa fluxo quente opticamente fino
  (RIAF), usado nos presets de Sgr A* e M87*. **Não afeta a cor.**
- **Gravidade de campo fraco**: Newton + 1PO (precessão do periélio) + termo
  gravitomagnético de Lense–Thirring. Vale para `r ≫ r_g`; dentro de
  3000 r_g o simulador troca para a geodésica exata de Kerr.
- **Deflexão `4M/b`** para raios que nunca entram na esfera de integração
  (erro < 0,2% para b > 100 r_g).
- **Empuxo no observador/ZAMO**: a transformação coordenada ↔ tétrade inclui
  lapse e frame dragging [B], mas o impulso próprio ainda usa separação de
  operadores e não modela propelente ou resposta estrutural [C].
- **Acoplamento do empuxo à geodésica**: separação de operadores de 1ª ordem
  (queda livre exata + impulso próprio no referencial ZAMO).
- **Órbitas hierárquicas** (cônicas ospitaladas): perturbações mútuas entre
  planetas são ignoradas.
- **Morfologia da Via Láctea**: disco exponencial + bojo + barra analíticos.
  A *orientação* do plano galáctico e as posições de catálogo são exatas.
- **Transferência paramétrica**: emissividade e opacidade são separadas e cada
  célula resolve `I=S(1-exp(-τ))`, mas não há coeficientes vindos de GRMHD nem
  calibração radiométrica absoluta.
- **Deslocamento espectral do céu de fundo**: tratado como corpo negro de
  6000 K para calcular a mudança de cor.

### VISUAL — estética, sem valor científico

Turbulência e braços espirais do disco, jatos relativísticos (o *beaming* do
jato é qualitativo), falsa cor educacional, bloom, vinheta, contraste,
saturação, densidade de estrelas do modo cinematográfico, nebulosas.

### Uma normalização que você precisa saber

O brilho do disco é **normalizado pelo próprio pico** de cada buraco negro.
Sem isso, seis dos oito presets renderizariam pretos: o disco de Sgr A* é
~10⁷ vezes mais fraco que o de um quasar. A **cor** (temperatura) continua
física, e a **luminosidade absoluta real** aparece no painel científico.
Um disco de acreção real ofusca qualquer estrela do céu por muitas ordens de
grandeza — aqui essa razão é comprimida para caber num monitor.

---

## O detalhe que quase todo simulador erra

Um fóton que **chega** na câmera pela linha de visada `n` tem momento espacial
ao longo de `-n`:

```
p^μ = e_t̂^μ − n^i e_î^μ
```

e sua história passada sai integrando o parâmetro afim **para trás**.

Em Schwarzschild dá no mesmo traçar o fóton "emitido pela câmera" ao longo de
`+n` para frente, porque `t → −t` é simetria da métrica. **Em Kerr não é**:
seria preciso inverter também `φ`. Usar a convenção errada espelha o arraste
de referencial e **inverte o Doppler do disco** — a imagem fica plausível e
está errada.

O teste `lateralidade correta: desvio +y = fóton progrado = b crítico MENOR`
existe exatamente para travar isso.

---

## Derivação do fator de beaming

Com `p^μ` normalizado por `−p·u_obs = 1` e `λ` definido por `dx^μ/dλ = p^μ`:

```
I_ν,obs = ν_obs³ ∫ (j_ν'/ν'²) dλ_std        (invariância de Liouville)
λ_std = λ/ν_obs                              (normalização adotada)
ν' = ν_obs/g
⟹ I_ν,obs = ∫ g² j_{ν_obs/g} dλ
⟹ I_bol   = ∫ g³ j'_bol dλ
```

Consistente com a regra familiar `I ∝ g⁴` para um emissor discreto: `dλ = g ds'`,
e o `g` extra vem da transformação do comprimento de caminho.

Como o deslocamento Doppler de um corpo negro **continua sendo um corpo negro**
a temperatura `gT`, a cor observada sai de `blackbodyRGB(g·T)` — sem tabela
espectral.

---

## Precisão numérica em escala astronômica

Um `float32` tem ~7 dígitos. A 1 ano-luz, isso dá resolução de ~10⁹ m — mil
vezes a Terra. Três camadas resolvem:

1. **Toda a física em `float64`** (Number do JS), em metros absolutos.
2. **A câmera é sempre a origem** do referencial enviado à GPU.
3. **Cada domínio tem sua unidade**: `r_g` perto do buraco negro; unidade
   adaptativa (proporcional ao corpo mais próximo) para os corpos locais.

Há uma armadilha específica tratada em `main.glsl.js`: quando o raio nunca
entra na esfera de integração, reconstruir a origem como
`(BN − câmera) + (câmera − BN)` cancelaria catastroficamente. O campo
`Trace.integrated` existe para manter a origem na câmera nesse caso.

## Passo adaptativo do integrador

```
h = min( 0.09 (r − r₊) ,  0.010 r² ,  0.15 sin θ / |dθ/dλ| )
```

- **(a)** impede saltar por cima do horizonte;
- **(b)** vem de `dα/dλ ~ 2M/r²`: mantém a deflexão por passo em ~0,02 rad;
- **(c)** o eixo polar é singular em Boyer-Lindquist (`g^{φφ} ~ 1/sin²θ`).
  Um fóton com `|L|` pequeno mas não nulo tem ponto de retorno em
  `sin θ_min ~ |L|/√Q`, arbitrariamente perto do eixo, onde
  `dp_θ/dλ ~ L²/sin³θ` explode. Aproximar-se apenas de forma geométrica
  resolve o retorno em qualquer escala.

Sem **(c)** aparece uma linha preta ao longo do eixo de rotação — um artefato
que é fácil confundir com "algo físico".

---

## Arquitetura

```
src/
  core/         Constants Units MathUtils EventBus SimulationManager
                TimeManager FloatingOriginSystem SettingsManager
                PerformanceManager SaveSystem
  physics/      KerrMetric KerrGeodesic BlackHole RelativitySystem
                GravitySystem OrbitalMechanics
  universe/     UniverseManager StarCatalog StellarPhysics Presets
  render/       Renderer RayTracingSystem SkyRenderer PostProcess GLUtils
                shaders/  common kerr bodies sky main post
  control/      InputManager SpaceshipController CameraController
  ui/           ScientificHUD ControlPanel ComparisonMode
  audio/        AudioSystem
tools/          serve checkSyntax glslcheck rendercheck
tests/          run.mjs
```

Física, renderização, interface e controle são separados: o `Renderer` **lê** o
estado do `SimulationManager` e nunca o altera.

### Pipeline de renderização

```
[esfera celeste equirretangular HDR — construída uma vez]
        ↓
[ray tracing de Kerr, 1 geodésica por pixel]  →  [bloom + exposição + tonemap]  →  tela
```

Ordem física dentro do shader (a ordem importa):

1. direção do pixel no referencial **próprio** da câmera
2. aberração relativística → referencial local estático/ZAMO
3. integração da geodésica nula de Kerr (referencial do buraco negro)
4. corpos locais e céu **ao longo do raio já defletido**
5. deslocamentos de frequência: gravitacional (`1/E`) e Doppler da nave

O passo 4 é o que faz planetas e estrelas do sistema também sofrerem lente
gravitacional, com imagens múltiplas, sem nenhum truque de tela: eles são
esferas analíticas testadas contra o raio **depois** de curvado.

---

## Regimes dinâmicos da nave

| Regime | Quando | O que roda |
|---|---|---|
| `newton` | r > 3000 r_g | Newton + 1PO + Lense-Thirring, com integração relativística da velocidade |
| `gr` | r ≤ 3000 r_g | **geodésica temporal exata de Kerr**, integrada em tempo próprio pelo mesmo hamiltoniano do ray tracer |

A troca tem histerese. Não há aerodinâmica: desligar os motores mantém a
velocidade, e rotação e translação são independentes (dá para voar de ré
olhando para frente).

---

## Exportação em alta resolução

Aba **Exportar**. PNG (sem perdas), JPEG, WebP e AVIF — os disponíveis são
detectados no navegador; PNG existe sempre. Presets 1080p, 2K, 4K, 5K e 8K,
mais tamanhos
livres, com supersampling de 1× a 3×.

Antes de alocar, o simulador calcula ladrilhos, raios e pico conservador de
memória. Planos acima de 384 MiB estimados ou 16384 px por eixo são bloqueados;
o ladrilhamento protege a GPU, mas não elimina o custo do canvas final.

**Como 8K cabe numa GPU comum.** Um alvo RGBA16F de 7680×4320 com 2× de
supersampling pediria ~1 GB e estouraria o limite de textura de muitas placas.
Em vez disso:

1. um passe de quadro inteiro em baixa resolução mede a exposição e produz o
   **bloom** — que é um filtro largo e de baixa frequência, então calculá-lo em
   escala reduzida é correto e elimina costura entre ladrilhos;
2. a cena é renderizada em **ladrilhos** na resolução final. Cada raio é
   independente dos vizinhos, então o traçado geodésico é perfeitamente
   ladrilhável: não existe costura possível no conteúdo;
3. cada ladrilho é composto e lido para um canvas 2D, com redução por média de
   caixa quando há supersampling.

O laço da simulação fica **suspenso** durante a captura — sem isso o disco
giraria entre um ladrilho e outro e as bordas não casariam.

O teste `check:render` mede a costura: compara a coluna na fronteira do
ladrilho com uma coluna interna. Resultado: **3,48 contra 3,46 níveis** —
indistinguível.

Nome base fixo `BuracoNegro`, com sufixo incremental (`BuracoNegro-01.png`).
`canvas.toBlob` não embute EXIF: as imagens saem sem geolocalização, data,
dispositivo ou qualquer outro metadado além dos dados da imagem.

### Papel de parede

Presets de desktop 16:9, ultrawide 21:9, super ultrawide 32:9, tablet 4:3 e
celular 9:19,5. Escolher um define a resolução **e** aplica o enquadramento
cinematográfico — o buraco negro sai do centro para um ponto de terço, com o
ângulo calculado a partir do campo de visão horizontal, de modo que a
composição é a mesma em 16:9 e em 32:9.

A interface é um overlay de DOM sobre o canvas; a imagem exportada nunca a
contém.

### Presets de qualidade

LOW · MEDIUM · HIGH · ULTRA · CINEMATIC. Controlam **apenas custo e fidelidade
numérica** — resolução interna, orçamento de passos da geodésica, tamanho do
passo, raio de integração e resolução da esfera celeste. Não tocam em bloom,
contraste ou saturação: isso é trabalho dos perfis REALISTIC / CINEMATIC.
Cada preset declara piso científico e orçamento de GPU; saves antigos são
migrados para os novos nomes.

`renderHeight` é um **teto**, não um alvo: numa janela de 720 linhas, "4K"
renderiza em 720. Passar disso seria supersampling em tempo real, que custa o
quadrado do fator e não aparece na tela. Supersampling de verdade existe — na
exportação, que é onde faz sentido.

### Enquadramentos de câmera

Ícônico, regra dos terços, polar, rasante, perfil exato e panorâmico (tecla
`F4` cicla). Todos posicionam o observador em unidades de r_g, então funcionam
igual para 10 M☉ e para 10⁹ M☉. Esses enquadramentos são câmeras ancoradas para
composição; não representam, por si só, uma órbita geodésica ou o empuxo
necessário para pairar.

## Controles

| Tecla | Ação |
|---|---|
| `W`/`S` `A`/`D` `R`/`F` | empuxo nos seis graus de liberdade |
| `Q`/`E` | rolagem · mouse: guinada/arfagem |
| `Shift` / `Ctrl` | empuxo máximo / fino |
| `X` / `Z` | corta empuxo (mantém inércia) / freio inercial |
| `Espaço` · `T`/`G` | piloto automático · alvo seguinte/anterior |
| `1` `2` `3` | modo Livre / Nave / Científico |
| `O` | insere órbita circular no raio atual |
| `L` `M` `K` `C` | trajetória · marcadores · relógios · comparação |
| `,` `.` `P` | escala de tempo · pausa |
| `U` `TAB` `H` | unidades · ocultar interface · ajuda |
| `F2` `F4` | capturar imagem · ciclar enquadramentos |

---

## Som

**O vácuo não propaga som.** Nada do que acontece fora do casco é audível.
O que se ouve é o que a estrutura da nave transmite até a cabine: motores,
vibração, sistemas, alarmes — e rádio, que é onda eletromagnética, não
acústica, e por isso é a única coisa "externa" audível. Toda a síntese é
WebAudio; não há arquivos de áudio.

---

## Verificação

`npm test` roda 156 verificações contra resultados analíticos, invariantes e
casos de robustez de estado/tempo/exportação.

`node tools/rendercheck.mjs` vai além: abre o simulador num navegador headless,
renderiza e **mede a imagem**. Resultados atuais:

| Medida | Medido | Previsto | Fonte da previsão |
|---|---|---|---|
| Sombra de Schwarzschild (por área) | 83,92 px | 83,94 px | `sin ψ = (3√3/r)√(1−r_s/r)` |
| Sombra de Schwarzschild (varredura) | 83,75 px | — | concorda com a área |
| Borda **retrógrada** de Kerr (a*=0,95) | 110,5 px | 113,0 px | `ξ(r_ph)` de Chandrasekhar |
| Borda **prógrada** de Kerr (a*=0,95) | 43,3 px | 41,3 px | idem |
| Simetria ao longo do eixo de spin | 65,5 / 64,3 px | iguais | axissimetria de Kerr |
| Assimetria Doppler do disco | 35,4 % | > 0 | beaming relativístico |

Se a integração das geodésicas, a convenção de campo de visão ou as unidades
estiverem erradas, esses números não fecham. As imagens ficam em `tools/out/`.

Esses testes **já pegaram bugs reais** durante o desenvolvimento:

- o sentido do traçado invertido em Kerr (espelhava o arrasto de referencial);
- uma linha preta ao longo do eixo de rotação;
- uma "mordida" brilhante na borda retrógrada da sombra — raios que esgotavam
  o orçamento de passos enquanto espiralavam e então amostravam o céu;
- bloom aplicado **antes** da exposição automática, lavando o quadro;
- uma lei de magnitudes estelares invertida, que deixava o céu parecendo areia;
- exposição automática medindo com amostragem esparsa demais e perdendo o
  assunto entre as amostras;
- estrelas brilhantes desenhadas como manchas de quase 1° na textura do céu;
- o mapeamento Y invertido no blit dos ladrilhos de exportação.

`npm run check:app` fecha a última lacuna: sobe o `index.html` de verdade,
espera o boot, confere que os 15 campos do painel científico estão preenchidos,
que os 62 controles têm rótulo de fidelidade, que o modo comparação monta as
8 linhas, que o empuxo move a nave, que salvar/carregar funciona — e que a
cena renderiza conteúdo sem que o espaço deixe de ser majoritariamente escuro.

## Desempenho

O custo é dominado pela integração geodésica: ~4 avaliações do lado direito
por passo, ~150 passos, por pixel. Medido na máquina de teste (Intel HD
integrada de ~2012, headless — a GPU mais fraca que se pode esperar):

| Configuração | Resolução | ms/quadro |
|---|---|---|
| Padrão | 960×540 | ~583 |
| Piso cinematográfico (0,25 · 70 passos) | 320×180 | ~44 (23 fps) |

**Numa GPU moderna isso é uma a duas ordens de grandeza mais rápido.** Nessa
máquina antiga, o `PerformanceManager` degrada sozinho — e com resposta
proporcional, não em degraus fixos, para não deixar a tela travada por um
minuto antes de reagir. A ordem de degradação vai do menos ao mais nocivo
cientificamente: resolução → número de passos → tamanho do passo. No perfil
realista existe piso de 180 passos e o tamanho de passo configurado não é
degradado; o painel mostra orçamento efetivo e configurado.

Otimizações que valeram a pena, em ordem de impacto: reduzir de 14 para 3 as
divisões por avaliação do lado direito; não reconstruir a tríade ZAMO a cada
passo quando os jatos estão desligados; e eliminar a quadratura do tempo de
coordenada, que ninguém lia.

Uma que **não** valeu: afrouxar o passo perto da esfera de fótons. Órbitas de
fótons são instáveis, então raios rasantes são exponencialmente sensíveis ao
erro. Dobrar o coeficiente de 0,010 para 0,018 r² parece inofensivo e encolhe
a borda retrógrada da sombra de Kerr em 40% — sem que a imagem denuncie nada.

---

## Limites declarados de propósito

- **TDE.** As escalas, captura direta e fallback estão implementados [C]; a
  nuvem de 96 partículas é balística e educacional [D], sem hidrodinâmica,
  autogravidade, lente ou circularização.
- **Ondas gravitacionais.** Inspiral circular de quadrupolo e ringdown Kerr
  estão implementados. O intervalo de merger permanece bloqueado sem um
  catálogo externo de relatividade numérica com procedência; duas métricas
  Kerr nunca são superpostas como se fossem uma solução.
- **WebGPU.** O projeto está em WebGL2 e vai continuar. WebGPU daria acesso a
  compute shaders, mas o gargalo aqui é aritmética de ponto flutuante bruta na
  integração das geodésicas — não sincronização nem overhead de API. O ganho
  seria modesto e o custo seria perder Firefox e Safari mais antigos. Se e
  quando compute shaders passarem a valer (por exemplo, para uma simulação
  hidrodinâmica de verdade no disco), a troca se justifica.

## Limitações conhecidas

- Não há interior do horizonte: a simulação para na travessia. A extensão
  analítica de Kerr para dentro do horizonte de Cauchy é fisicamente
  duvidosa (instabilidade de inflação de massa) e enganosa de mostrar.
- Corpos locais são esferas analíticas — sem terreno com relevo real,
  sem pouso.
- A transferência radiativa é paramétrica; bandas radio/X/EHT são falsas cores
  declaradas e não constituem radiometria absoluta.
- Um punhado de raios rasantes ao eixo de rotação esgota o orçamento de
  passos e cai numa amostragem aproximada do céu.
- Sem evolução do spin, processo de Penrose, GRMHD ou síntese interferométrica.

## Contribuindo

O código é comentado em português e explica o *porquê* das decisões, não o
*o quê* do código. Se for mexer na física, rode `npm run verify` antes e
depois: os testes comparam com resultados analíticos publicados e já pegaram
vários bugs que a imagem não denunciava.

Se adicionar algo, classifique-o por nota A–E e, na interface, `FUND.`, `APROX`
ou `VISUAL`, sempre registrando referencial, domínio e erro. Um efeito
bonito vendido como resultado científico é o único tipo de contribuição que
não cabe aqui.

## Créditos e ferramentas

Física baseada em Kerr (1963), Bardeen, Press & Teukolsky (1972),
Chandrasekhar (1983), Shakura & Sunyaev (1973) e Novikov & Thorne (1973).
Posições estelares do Bright Star Catalogue (J2000). Parâmetros de Sgr A* e
M87* de EHT (2019, 2022) e GRAVITY (2019, 2020).

Desenvolvido com auxílio de IA (Claude) como ferramenta de programação. Toda a
física foi verificada contra resultados analíticos publicados — ver a suíte em
`tests/` e `tools/`.

## Licença

MIT — ver [LICENSE](LICENSE).
