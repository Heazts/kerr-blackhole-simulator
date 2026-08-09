# Renderização

## Pipeline

1. `SkyRenderer` gera uma textura equiretangular de catálogo + fundo procedural.
2. `RayTracingSystem` cria um raio por pixel, transforma-o para o sistema do
   buraco negro e integra a geodésica nula Kerr.
3. Raios capturados permanecem escuros; raios que escapam amostram o céu.
4. O disco volumétrico e corpos analíticos acumulam emissão ao longo do caminho.
5. O resultado `RGBA16F` passa por exposição, bloom e tonemapping.

O horizonte não é desenhado como esfera preta. A sombra emerge da captura de
raios. Isso não transforma o modelo emissivo do disco em astrofísica de grau A.

## Qualidade numérica

O custo principal é `pixels × passos × 4 avaliações RK4`. `maxSteps`,
`stepScale` e `integrateR` alteram erro/alcance; resolução, bloom e tonemap são
visuais. No perfil realista, adaptação reduz resolução antes de passos e mantém
o piso do orçamento LOW/MEDIUM/HIGH/ULTRA/CINEMATIC sem ampliar `stepScale`.

O HUD exibe passos efetivos e configurados. Uma captura desliga adaptação e usa
um estado congelado.

## Guias educacionais

Os guias opcionais colorem trajetórias conforme o menor raio atingido. Eles não
são superfícies 3D do espaço-tempo. ISCO é uma órbita material equatorial; a
ergosuperfície depende de latitude; a região de fótons Kerr não é esférica.

## Cor e radiometria

O pipeline é HDR, mas a tela é uma visualização tonemapeada. Autoexposição,
normalização por preset e bloom impedem inferir luminosidade absoluta pela cor
do pixel. Valores físicos escalares devem ser lidos no HUD, sempre com o domínio
de validade indicado.

## Determinismo

O perfil científico e a captura usam jitter espacial determinístico. O hash
temporal só é habilitado nos perfis visuais. Não há TAA/reprojeção.

## Material emissor e transferência

O renderer recebe um perfil radial pré-calculado de Page–Thorne com torque nulo
na ISCO. Thin, RIAF e cinematic usam geometrias/opacidades distintas. Cada
célula resolve `ΔI_obs = g³ Sν(1-exp(-Δτ))`; `h/g` aproxima o comprimento próprio
no fluido. A equação formal é covariante, mas emissividade, opacidade e plasma
RIAF continuam C porque não vêm de GRMHD.

Radio, raios X e EHT são falsas cores declaradas. EHT 2017 só é aceito com
RIAF + 230 GHz; combinações incompatíveis voltam a bolométrico e avisam no HUD.

## Testes visuais

- `npm run check:glsl`: compila e liga todos os programas em WebGL2 real.
- `npm run check:render`: mede sombra, assimetria Kerr, Doppler e costuras.
- `npm run check:app`: inicializa a aplicação e exercita UI/estado.

Imagens diagnósticas vão para `tools/out/` e não devem ser versionadas sem uma
razão explícita.
