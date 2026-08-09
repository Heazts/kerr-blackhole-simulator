# Desempenho e escalabilidade

## Modelo de custo

Para o traçador Kerr, custo cresce aproximadamente com área renderizada e número
de passos. Dobrar largura e altura custa cerca de 4×; dobrar passos custa cerca
de 2×. Bloom e céu têm custo secundário.

## Presets

HD, 2K, 4K e 8K são **tetos de resolução**, não promessa de que uma janela
menor será supersampled. Ultra prioriza passos/raio de integração. Cinematic é
voltado a imagem parada. A escala manual multiplica o teto; a escala efetiva
aparece em `PerformanceManager.report`.

## Política adaptativa

Ordem no perfil realista:

1. reduzir resolução até o piso do orçamento selecionado (0,25–0,35);
2. reduzir passos até o piso científico do orçamento (160–300);
3. manter o tamanho de passo configurado e reportar o piso científico.

No perfil cinematográfico, o sistema pode chegar a 70 passos e aumentar o passo.
Isso favorece continuidade visual, não medição.

## Tempo da simulação

Escala temporal solicitada não autoriza um passo físico arbitrário. Por quadro,
o integrador resolve no máximo 24 × 2% da escala dinâmica local. O excedente é
descartado e o HUD mostra “limitado”; relógios avançam somente pelo intervalo
integrado. Assim, reduzir FPS não cria saltos ocultos.

## Captura

`planCapture` calcula raios, ladrilhos e pico conservador de memória. O limite
atual é 384 MiB estimados e 16384 px por eixo. Esse orçamento deve ser revisto
com medições em navegadores alvo, nunca removido apenas porque a GPU aceita um
tile.

## Benchmark reproduzível

Registre navegador/GPU, viewport, DPR, preset, escala efetiva, passos efetivos,
`stepScale`, `integrateR`, cena e duração. Ignore os primeiros quadros de
compilação/aquecimento. Compare imagem e erro, não apenas FPS.

## Telemetria

`EXT_disjoint_timer_query_webgl2` mede tempo GPU sem bloquear quando disponível.
O HUD também mostra um limite inferior de VRAM calculado a partir dos alvos
RGBA16F, mipmaps, cadeia de bloom, céu e backbuffer. A estimativa não inclui
memória privada do driver e por isso usa o prefixo `≥`.

## Próximas otimizações seguras

- histograma de tempo por passe sobre as timer queries já instaladas;
- early-out e agrupamento de ramos sem alterar critérios físicos;
- compilação de variantes de shader por recurso;
- acumulação progressiva para modo parado;
- workers/encoder streaming para exportação, mantendo o canvas final sob limite.
