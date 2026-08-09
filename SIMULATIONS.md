# Simulações e domínios

As notas seguem a auditoria: A é referência profissional; B é fundamentado e
validado; C é uma aproximação com domínio explícito; D é educacional; E é
visual. Nenhum módulo abaixo transforma uma aproximação em resultado de
relatividade numérica ou GRMHD.

## Estado implementado

| Sistema | Implementação | Fidelidade |
|---|---|---:|
| Kerr estacionário único | métrica, geodésicas e sombra | B/B+ |
| Observador | tétrade ZAMO 3+1, lapse e frame dragging | B |
| Nave próxima | geodésica massiva + empuxo por operator splitting | B/C |
| Acreção fina | Shakura–Sunyaev ou fluxo integral Page–Thorne | C ou B/C |
| Acreção quente | RIAF paramétrico, opticamente fino | C |
| Transferência | solução formal por célula, emissividade e opacidade separadas | C |
| TDE | escalas analíticas, fallback e nuvem balística | C/D |
| Binária compacta | inspiral circular de quadrupolo | C |
| Merger | somente catálogo externo de relatividade numérica validado | bloqueado sem NR |
| Ringdown | modo quase-normal Kerr `l=m=2,n=0` | B |

## Disrupção de maré

`TransientModels.js` calcula o raio de maré, testa captura direta e estima o
tempo de retorno do material mais ligado. Depois do pico, a taxa de fallback
segue `t^-5/3`. A visualização usa 96 partículas determinísticas em trajetórias
balísticas.

O modelo não inclui hidrodinâmica, autogravidade, choques, circularização,
resfriamento nem feedback radiativo. As partículas são uma ilustração D; as
escalas e a lei assintótica são C. A camada aditiva também não sofre lente ou
ocultação pelo ray tracer principal.

## Binária, merger e ringdown

O inspiral usa a aproximação circular de Peters–Mathews: chirp de quadrupolo,
amplitude de strain, evolução de frequência e tempo até coalescência. É válido
quando a separação ainda permite campo fraco e velocidades não extremas. Não é
EOB nem uma evolução numérica de dois horizontes.

O intervalo de merger aparece explicitamente como `NR REQUIRED`. O catálogo só
aceita séries com identificador, fonte, tempo e strain; sem uma série válida o
estado permanece `nr-required`. O projeto não soma duas métricas Kerr nem
interpola uma onda fictícia.

O ringdown usa um ajuste calibrado da frequência e do fator de qualidade do
modo Kerr dominante. Ele fornece escala física do remanescente, mas não torna
contínua uma forma de onda cujo merger está ausente.

## Disco e bandas

- `thin`: perfil fino Newtoniano;
- `nt`: fluxo relativístico Page–Thorne, torque nulo na ISCO;
- `riaf`: densidade, altura e temperatura eletrônica paramétricas;
- `cinematic`: perfil visual sem pretensão quantitativa.

Radio, raios X e o modo EHT usam falsas cores declaradas. A comparação EHT
2017 só é considerada compatível com RIAF em 230 GHz; qualquer outra combinação
é recusada como comparação e volta à exibição bolométrica.

## Ainda fora do escopo

- GRMHD, MHD resistiva, reconexão e plasma cinético;
- estrela deformável e TDE hidrodinâmico;
- modelo EOB completo ou evolução numérica de uma binária;
- catálogo NR embutido ou download silencioso de dados;
- calibração radiométrica absoluta e síntese interferométrica do EHT;
- evolução secular da massa e do spin pelo material absorvido.

Cada extensão deve trazer referência primária, domínio, nota A–E, invariantes,
fixtures independentes, política de erro e declaração correspondente na UI e
na exportação.
