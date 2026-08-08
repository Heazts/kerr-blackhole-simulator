/**
 * Geracao da esfera celeste em textura equirretangular HDR.
 *
 * A textura e construida UMA VEZ na inicializacao e depois so amostrada
 * pela direcao final do raio — por isso a lente gravitacional distorce
 * o ceu REAL (posicoes de catalogo incluidas), e nao um efeito de tela.
 *
 * Conteudo:
 *   - Via Lactea em coordenadas galacticas verdadeiras (matriz de rotacao
 *     equatorial J2000 -> galactica passada como uniform)
 *   - faixas de poeira, bojo central, gradiente radial
 *   - nebulosas de emissao/reflexao ao longo do plano
 *   - galaxias distantes fora da zona de evitamento
 *   - estrelas de catalogo e estrelas procedurais (desenhadas como quads
 *     instanciados num segundo passo)
 *
 * FIDELIDADE: [APROXIMADO] a morfologia da Galaxia e um modelo analitico
 * (disco exponencial + bojo). [EXATO] a orientacao do plano galactico e as
 * posicoes das estrelas de catalogo (J2000).
 */

export const SKY_BG_FS = /* glsl */`#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec2  uSize;
uniform mat3  uGalMat;        // equatorial J2000 -> galactica
uniform float uSeed;
uniform float uMilkyWay;      // intensidade da Via Lactea
uniform float uNebula;        // intensidade das nebulosas
uniform float uGalaxies;
uniform float uDustAmount;

__COMMON__

/* Perfil da Via Lactea em coordenadas galacticas */
vec3 milkyWay(vec3 g, out float dustMask){
  float b = asin(clamp(g.z, -1.0, 1.0));
  float l = atan(g.y, g.x);
  float ab = abs(b);

  // disco: duas escalas de altura (populacao fina + espessa)
  float thin  = exp(-ab/0.038);
  float thick = exp(-ab/0.16);

  // gradiente longitudinal: brilha na direcao do centro galactico
  float towardCenter = 0.5 + 0.5*cos(l);
  float radial = mix(0.16, 1.0, pow(towardCenter, 2.2));

  // bojo
  float bulge = exp(-(l*l)/0.085 - (b*b)/0.030);
  // barra
  float bar = exp(-(l*l)/0.55 - (b*b)/0.012);

  float base = (thin*0.85 + thick*0.28)*radial + bulge*1.5 + bar*0.35;

  // granulacao de estrelas nao resolvidas: fina, nao em manchas grandes
  vec3 q = g*150.0;
  float gran = fbm(q, 5, 2.2, 0.55);
  float gran2 = fbm(q*5.0 + 17.0, 4, 2.3, 0.5);
  float large = fbm(g*11.0, 4, 2.1, 0.55);
  base *= (0.80 + 0.45*gran*(0.5 + 0.8*gran2))*(0.85 + 0.30*large);

  // faixas de poeira: absorcao concentrada no plano
  float dl = fbm(g*9.0 + vec3(3.1, 7.7, 1.3), 5, 2.35, 0.55);
  float dl2 = fbm(g*26.0 + vec3(9.0), 4, 2.2, 0.5);
  float dustBand = exp(-ab/0.022)*smoothstep(0.35, 0.85, dl)*(0.55 + 0.6*dl2);
  dustMask = clamp(dustBand*uDustAmount*1.35, 0.0, 0.94);
  base *= (1.0 - dustMask);

  // cor: bojo mais quente (populacao velha), disco mais azul (estrelas jovens)
  vec3 cDisk  = vec3(0.72, 0.79, 1.00);
  vec3 cBulge = vec3(1.00, 0.86, 0.66);
  float bw = clamp(bulge*1.4 + bar*0.4, 0.0, 1.0);
  vec3 col = mix(cDisk, cBulge, bw);

  return col*base;
}

/* Nebulosas: blobs de fBm ancorados perto do plano galactico */
vec3 nebulae(vec3 g){
  vec3 acc = vec3(0.0);
  for(int i=0;i<7;i++){
    float fi = float(i);
    vec3 h = hash33(vec3(fi*13.77 + uSeed, 4.11, 9.3));
    float l = (h.x*2.0 - 1.0)*PI;
    float b = (h.y*2.0 - 1.0)*0.16;
    vec3 c = vec3(cos(b)*cos(l), cos(b)*sin(l), sin(b));
    float ang = acos(clamp(dot(g, c), -1.0, 1.0));
    float R = 0.06 + h.z*0.20;
    if(ang > R*2.4) continue;

    float falloff = exp(-(ang*ang)/(R*R*0.55));
    vec3 q = g*(9.0 + h.z*16.0) + fi*31.0;
    float n = fbm(q, 6, 2.25, 0.55);
    float n2 = turbulence(q*2.6 + 5.0, 4, 2.3, 0.5);
    float d = falloff*pow(max(n*1.25 - 0.28, 0.0), 1.5)*(0.5 + 0.9*n2);

    // paleta: H-alfa, [O III], reflexao azul
    vec3 col;
    float t = fract(h.x*7.31 + fi*0.37);
    if(t < 0.45)      col = vec3(0.95, 0.24, 0.26);          // emissao H-alfa
    else if(t < 0.72) col = vec3(0.20, 0.78, 0.70);          // [O III]
    else              col = vec3(0.38, 0.52, 1.00);          // reflexao
    // nucleo mais quente
    col = mix(col, vec3(1.0, 0.85, 0.75), pow(falloff, 3.0)*0.5);
    acc += col*d;
  }
  return acc;
}

/* Galaxias distantes: elipses pequenas, evitando o plano galactico */
vec3 distantGalaxies(vec3 g){
  vec3 acc = vec3(0.0);
  float b = abs(asin(clamp(g.z, -1.0, 1.0)));
  float avoid = smoothstep(0.10, 0.42, b);   // zona de evitamento
  if(avoid < 0.02) return acc;

  vec3 p = g*7.0;
  vec3 ip = floor(p);
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 cell = ip + vec3(float(x), float(y), float(z));
    vec3 h = hash33(cell + uSeed*0.137);
    if(h.z > 0.16) continue;                  // densidade de galaxias
    vec3 cdir = normalize(cell + h*0.9);
    float ang = acos(clamp(dot(g, cdir), -1.0, 1.0));
    float R = 0.0035 + h.x*0.010;
    if(ang > R*4.0) continue;

    // achatamento aleatorio (elipticas e espirais de perfil)
    vec3 axis = normalize(hash33(cell + 3.7)*2.0 - 1.0);
    vec3 cr = cross(axis, g);
    if(dot(cr, cr) < 1e-8) cr = cross(vec3(0.0, 0.0, 1.0), g + vec3(1e-3));
    vec3 t1 = normalize(cr);
    float el = 0.25 + h.y*0.75;
    float dp = dot(normalize(g - cdir*dot(g, cdir) + vec3(1e-6)), t1);
    float rr = ang*mix(1.0, 1.0/max(el, 0.2), abs(dp));

    float core = exp(-rr/(R*0.30));
    float halo = exp(-rr/(R*1.25));
    float bright = (0.35 + h.y*0.9)*(core*1.2 + halo*0.45);
    vec3 col = mix(vec3(1.0, 0.92, 0.78), vec3(0.78, 0.86, 1.0), h.x);
    acc += col*bright*avoid;
  }
  return acc;
}

void main(){
  vec2 uv = gl_FragCoord.xy/uSize;
  vec3 d = equirectToDir(uv);        // direcao no referencial equatorial J2000
  vec3 g = uGalMat*d;                // -> galactico

  float dust;
  vec3 col = milkyWay(g, dust)*uMilkyWay*0.030;
  col += nebulae(g)*uNebula*0.055*(1.0 - dust*0.7);
  col += distantGalaxies(g)*uGalaxies*0.020;

  // luz de fundo extragalactica + zodiacal difusa (muito fraca)
  col += vec3(0.0016, 0.0018, 0.0026);

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

/**
 * Passo 2: estrelas desenhadas como quads instanciados na textura equirretangular.
 * Cada instancia carrega direcao (xyz), magnitude aparente e indice de cor B-V.
 * O quad e alargado em u por 1/sin(theta) para compensar a distorcao da projecao.
 */
export const SKY_STARS_VS = /* glsl */`#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;      // [-1,1]^2
layout(location = 1) in vec3 aDir;         // direcao unitaria (equatorial)
layout(location = 2) in vec2 aMagBV;       // (magnitude, B-V)

uniform vec2  uSize;
uniform float uPixelScale;
uniform float uMagLimit;
uniform float uStarSize;

out vec2  vCorner;
out float vFlux;
out float vTemp;

#define PI 3.141592653589793

void main(){
  float theta = acos(clamp(aDir.z, -1.0, 1.0));
  float phi   = atan(aDir.y, aDir.x);
  vec2 uv = vec2(phi/(2.0*PI) + 0.5, theta/PI);

  // fluxo relativo a partir da magnitude aparente
  float flux = pow(10.0, -0.4*(aMagBV.x - uMagLimit));
  vFlux = flux;

  // temperatura efetiva a partir de B-V (Ballesteros 2012)
  float bv = clamp(aMagBV.y, -0.4, 2.0);
  vTemp = 4600.0*(1.0/(0.92*bv + 1.7) + 1.0/(0.92*bv + 0.62));

  /* Raio do quad em texels.
     Estrela e fonte PONTUAL: o tamanho aparente vem do brilho (glare, bloom),
     nao da geometria. Deixar o raio crescer sem limite com o fluxo pinta
     Sirius como uma mancha de quase 1 grau. O teto de 4 texels mantem o
     nucleo compacto e deixa o bloom fazer o trabalho do halo. */
  float rad = min(uStarSize*(0.85 + 0.45*log(1.0 + flux)), 4.0);
  float st = max(sin(theta), 0.02);
  vec2 texel = vec2(rad/st, rad)/uSize*2.0;
  texel.x = min(texel.x, 0.55);

  vCorner = aCorner;
  gl_Position = vec4((uv*2.0 - 1.0) + aCorner*texel, 0.0, 1.0);
}
`;

export const SKY_STARS_FS = /* glsl */`#version 300 es
precision highp float;
in vec2  vCorner;
in float vFlux;
in float vTemp;
out vec4 fragColor;

__COMMON__

/* Escala radiometrica comum a toda a cena.
   Referencia: fundo de ceu extragalactico = 0.002 (ver SKY_BG_FS).
   Com STAR_SCALE = 0.05, uma estrela no limite a olho nu (mag 6.6) fica da
   ordem de uma mancha brilhante da Via Lactea, e Sirius (mag -1.46) fica
   ~1600 vezes acima dela — que e a razao real de fluxo. */
#define STAR_SCALE 0.05

void main(){
  float r = length(vCorner);
  if(r > 1.0) discard;
  // PSF: nucleo gaussiano estreito + halo de difracao suave
  float core = exp(-r*r*13.0);
  float halo = exp(-r*3.1)*0.22;
  float I = (core + halo)*vFlux*STAR_SCALE;
  vec3 col = blackbodyRGB(vTemp)*I;
  fragColor = vec4(col, 1.0);
}
`;

/**
 * Camada analitica de estrelas nitidas, avaliada por pixel no shader principal.
 * Mantem as estrelas pontuais em qualquer zoom (a textura de fundo sozinha
 * ficaria borrada em campos de visao estreitos).
 *
 * Cada celula da grade direcional contem no maximo uma estrela, confinada ao
 * miolo da celula — assim nao e preciso varrer os vizinhos.
 */
export const SKY_SHARP_GLSL = /* glsl */`

uniform float uSharpStars;     // intensidade global
uniform float uStarDensity;    // multiplicador de densidade (modo cinematico)
uniform mat3  uGalMatF;
uniform float uPixelAngle;     // radianos por pixel (para escalar a PSF)

/* Numero de celulas atravessadas pela esfera unitaria ~ 4 pi scale^2.
   As densidades abaixo foram escolhidas para dar ~50 mil estrelas no total —
   da ordem do que um instrumento modesto ve, nao milhoes. Ocupacao baixa
   (0.2% a 2%) tambem evita que a grade das celulas fique visivel. */
vec3 sharpStarLayer(vec3 d, float scale, float density, float seed, float magBase){
  vec3 p = d*scale;
  vec3 cell = floor(p);
  vec3 h1 = hash33(cell + seed);
  if(h1.z > density) return vec3(0.0);

  // confina a estrela ao miolo da celula (assim nao e preciso varrer vizinhos)
  vec3 jitter = (h1 - 0.5)*0.62;
  vec3 sdir = normalize(cell + 0.5 + jitter);
  float ang = acos(clamp(dot(d, sdir), -1.0, 1.0));

  /* Distribuicao de magnitudes seguindo N abaixo de m ~ 10^0.6m :
       m = m_lim + log10(u)/0.6,  com u uniforme entre 0 e 1
     Isso concentra as estrelas PERTO DO LIMITE DE MAGNITUDE, as fracas, com
     uma cauda fina de brilhantes — como no ceu real. Somar em vez de subtrair
     inverteria a lei e deixaria quase toda estrela brilhante. */
  float u = max(fract(h1.x*137.13 + h1.y*71.7), 1e-4);
  float mag = magBase + log(u)/(0.6*log(10.0));
  float flux = pow(10.0, -0.4*(mag - 6.2));

  // concentracao para o plano galactico
  vec3 g = uGalMatF*sdir;
  float b = abs(asin(clamp(g.z, -1.0, 1.0)));
  flux *= mix(0.25, 1.0, exp(-b/0.30));

  float sig = max(uPixelAngle*0.9, 1e-6);

  /* Normalizacao de FLUXO CONSTANTE.
     Uma estrela e fonte pontual: o que nao pode mudar com a resolucao e a
     energia TOTAL, nao o brilho de pico. Como a PSF tem largura proporcional
     ao angulo por pixel, seu pico precisa escalar com 1/sig^2 para que a
     integral fique fixa. Sem isso, exportar em 4K com supersampling apaga o
     campo estelar: cada estrela vira sub-pixel e a media de caixa a dilui.
     SIG_REF calibra a aparencia atual (~62 graus de campo sobre 1080 linhas).
     O teto evita que em 8K uma estrela vire um pixel estourado. */
  const float SIG_REF = 0.0009;
  float norm = min((SIG_REF*SIG_REF)/(sig*sig), 9.0);

  float core = exp(-(ang*ang)/(sig*sig));
  float spike = exp(-ang/(sig*3.0))*0.08;
  float I = (core + spike)*flux*norm;
  if(I < 1e-5) return vec3(0.0);

  float bv = mix(-0.3, 1.7, pow(fract(h1.y*53.7 + 0.31), 1.6));
  float T = 4600.0*(1.0/(0.92*bv + 1.7) + 1.0/(0.92*bv + 0.62));
  return blackbodyRGB(T)*I;
}

/* Tres camadas, ~8 mil estrelas no total — da ordem do que se ve a olho nu
   num ceu perfeito. Densidade maior nao fica "rica": vira ruido sal-e-pimenta,
   ainda mais quando a lente gravitacional comprime o ceu inteiro num anel.
   Ocupacao das celulas bem abaixo de 1% para que a grade nao apareca. */
vec3 sharpStars(vec3 d){
  if(uSharpStars <= 0.0) return vec3(0.0);
  float k = uStarDensity;
  vec3 c = vec3(0.0);
  c += sharpStarLayer(d,  400.0, 0.0011*k, 1.7, 6.2);
  c += sharpStarLayer(d,  850.0, 0.00028*k, 9.3, 7.6);
  c += sharpStarLayer(d, 1700.0, 0.00008*k, 4.1, 9.0);
  return c*uSharpStars;
}
`;
