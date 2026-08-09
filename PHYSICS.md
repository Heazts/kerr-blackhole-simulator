# Física e domínios de validade

## Convenções e escala

O espaço-tempo central é Kerr em Boyer–Lindquist, assinatura `(-,+,+,+)` e
unidades geométricas `G=c=M=1`. A cena trabalha em SI e usa `r_g=GM/c²` como
fronteira. As notas são: A referência profissional; B fundamentado e validado;
C aproximação com domínio; D educacional; E visual.

## Kerr, geodésicas e sombra — B/B+

- métrica, inversa e derivadas analíticas;
- Hamiltoniano nulo/timelike, energia, momento angular e Carter verificados;
- RK4 adaptativo em CPU/GPU e captura no horizonte;
- campo fraco fora da esfera numérica por `4M/b` de primeira ordem;
- contorno analítico testado para Schwarzschild e Kerr em vários spins e inclinações.

A sombra é o conjunto de direções capturadas, não o anel emissivo do plasma.

## Observador e nave — B na transformação; C com empuxo

`ObserverFrame.js` implementa o Jacobiano da carta esferoidal oblata e a
decomposição 3+1 do ZAMO:

```text
beta^r_hat     = sqrt(g_rr) dr/dt / alpha
beta^theta_hat = sqrt(g_tt) dtheta/dt / alpha
beta^phi_hat   = sqrt(g_pp) (dphi/dt - omega) / alpha
```

As inversas incluem lapse `alpha` e frame dragging `omega`. Câmera, entrada e
saída da nave e previsão Kerr usam o mesmo contrato; ida/volta é testada em
Schwarzschild, equador, campo distante e Kerr quase extremo. No modo científico
a câmera é uma tétrade ZAMO local ancorada no evento exibido, não uma órbita
geodésica simulada.

Queda livre é geodésica Kerr. Empuxo continua C: o impulso próprio é aplicado
por operator splitting no frame local, sem modelo de propelente nem estrutura.

## Acreção e transferência — B/C/E conforme o modelo

- `thin`: Shakura–Sunyaev Newtoniano [C];
- `nt`: fluxo integral Novikov–Thorne/Page–Thorne, torque nulo na ISCO [B para
  o perfil equatorial; C na atmosfera];
- `riaf`: densidade, altura e temperatura eletrônica paramétricas [C];
- `cinematic`: perfil livre/turbulência [E].

Cada célula usa a solução formal `ΔI_obs=g³Sν(1-exp(-Δτ))`. O caminho próprio
é aproximado por `h/g`; emissividade e opacidade não vêm de GRMHD, logo uma
imagem não é radiometria absoluta nem previsão do EHT. Radio/X/EHT são falsas
cores declaradas e EHT só aceita RIAF em 230 GHz.

## Transitórios

- TDE: raio de maré, captura direta, escala de fallback `t^-5/3` [C] e 96
  partículas balísticas sem hidrodinâmica/autogravidade [D];
- binária: inspiral circular quadrupolar Peters–Mathews [C];
- merger: bloqueado em `nr-required` sem série NR com procedência;
- ringdown: ajuste do QNM Kerr `l=m=2,n=0` [B].

## Referências primárias

- Bardeen, Press & Teukolsky (1972): https://www.osti.gov/biblio/4585183
- Page & Thorne (1974): https://articles.adsabs.harvard.edu/pdf/1974ApJ...191..499P
- Peters & Mathews (1963): https://doi.org/10.1103/PhysRev.131.435
- Berti, Cardoso & Will (2006): https://arxiv.org/abs/gr-qc/0512160
- EHT M87* VI (2019): https://arxiv.org/abs/1906.11243
- EHT Sgr A* (2023): https://arxiv.org/abs/2311.08680
- NIST/CODATA: https://physics.nist.gov/cuu/Constants/
