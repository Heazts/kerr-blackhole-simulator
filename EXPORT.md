# Exportação de imagem

## Fluxo

1. Detectar suporte real a PNG/JPEG/WebP/AVIF.
2. Construir `planCapture` com dimensões, supersampling e tile real.
3. Bloquear plano acima do orçamento antes de qualquer grande alocação.
4. Congelar simulação e adaptação.
5. Medir exposição/bloom em passe global reduzido.
6. Traçar, compor e ler cada tile.
7. Reduzir supersampling por média de caixa, codificar e baixar.
8. Restaurar renderer/câmera em `finally`.

## Presets

1080p, 2K, 4K, 5K (5120×2880) e 8K, além de wallpapers 16:9, 21:9,
32:9, 4:3 e 9:19,5. Largura e altura customizadas são entradas numéricas
validadas pelo schema.

## Segurança de memória

Ladrilhar protege alvos HDR da GPU, mas o canvas final e a codificação são
monolíticos. O pré-voo considera duas cópias aproximadas do frame, buffers do
tile e passe de exposição. Planos inseguros desabilitam o botão e também são
rejeitados dentro de `CaptureSystem.capture`, evitando bypass pela API.

## Formatos e nomes

- PNG é o fallback sem perdas.
- JPEG/WebP/AVIF usam o parâmetro de qualidade quando o navegador os suporta.
- base `BuracoNegro`, seguida por `-01`, `-02` etc.
- `canvas.toBlob` não adiciona EXIF por este aplicativo.

## Limitações

Não há cancelamento cooperativo nem encoder streaming. Perda do contexto no
meio de uma captura depende do erro do browser e pode exigir recarregar. Uma
captura científica futura deve acompanhar JSON com preset, câmera, constantes,
fidelidade efetiva, data e versão do código; isso ainda não foi implementado.
