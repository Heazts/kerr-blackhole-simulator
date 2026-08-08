/**
 * Pos-processamento cinematografico: exposicao (manual ou automatica),
 * bloom moderado, tonemapping, vinheta, motion blur opcional e dithering.
 *
 * Regra de ouro do projeto: o espaco continua predominantemente ESCURO.
 * O bloom nunca "levanta" o preto — ele so soma energia acima do limiar.
 */

export const FS_QUAD_VS = /* glsl */`#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main(){
  vUv = aPos*0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

/**
 * Extrai a parte da imagem acima do limiar de bloom (com joelho suave).
 *
 * IMPORTANTE: a exposicao e aplicada AQUI, com a mesma formula da composicao.
 * Se o bloom fosse extraido do HDR cru, ele viria numa escala centenas de
 * vezes maior que a imagem exposta e lavaria o quadro inteiro de branco.
 */
export const BLOOM_PREFILTER_FS = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform sampler2D uAdapt;
uniform float uThreshold;
uniform float uKnee;
uniform float uExposure;
uniform int   uAutoExposure;
uniform float uAutoKey;
uniform float uMaxExposure;

void main(){
  float e = uExposure;
  if(uAutoExposure == 1){
    float avg = max(texture(uAdapt, vec2(0.5)).r, 1e-7);
    e = clamp(e*uAutoKey/avg, 1e-4, uMaxExposure);
  }
  vec3 c = texture(uTex, vUv).rgb*e;
  float br = max(c.r, max(c.g, c.b));
  float knee = max(uKnee, 1e-4);
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0*knee);
  soft = soft*soft/(4.0*knee);
  float w = max(soft, br - uThreshold)/max(br, 1e-5);
  fragColor = vec4(c*w, 1.0);
}
`;

/* Desfoque gaussiano separavel de 9 amostras (executado em varias escalas) */
export const BLUR_FS = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uDir;          // (1/w, 0) ou (0, 1/h)

void main(){
  vec3 s = texture(uTex, vUv).rgb*0.2270270270;
  vec2 o1 = uDir*1.3846153846;
  vec2 o2 = uDir*3.2307692308;
  s += (texture(uTex, vUv + o1).rgb + texture(uTex, vUv - o1).rgb)*0.3162162162;
  s += (texture(uTex, vUv + o2).rgb + texture(uTex, vUv - o2).rgb)*0.0702702703;
  fragColor = vec4(s, 1.0);
}
`;

/* Soma progressiva das escalas de bloom */
export const BLOOM_UP_FS = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform sampler2D uPrev;
uniform float uMix;
void main(){
  fragColor = vec4(texture(uTex, vUv).rgb + texture(uPrev, vUv).rgb*uMix, 1.0);
}
`;

/**
 * Adaptacao temporal da exposicao automatica, num alvo de 1x1.
 *
 * A media simples da imagem NAO serve para o espaco: a cena e quase toda
 * preta, entao a media tende a zero e a exposicao explode, transformando o
 * ruido de fundo num borrao branco. O que se quer e o equivalente a
 * fotometria pontual: expor pelo ASSUNTO (o disco, um planeta, um aglomerado).
 *
 * Aqui a medicao pega o maximo entre blocos grandes da imagem (via mipmap) e
 * mistura um pouco da media global para estabilidade.
 */
export const ADAPT_FS = /* glsl */`#version 300 es
precision highp float;
out vec4 fragColor;
uniform sampler2D uHdr;
uniform sampler2D uPrev;
uniform float uRate;
uniform float uMaxLod;

const vec3 W = vec3(0.2126, 0.7152, 0.0722);

void main(){
  /* Brilho da regiao mais luminosa.
     A grade precisa COBRIR a imagem inteira nesse nivel de mipmap: com
     amostragem esparsa o assunto passa entre as amostras, a medicao devolve
     um pico baixo e a exposicao estoura o quadro todo de branco. Em
     uMaxLod - 4 a imagem tem ~20x11 texels; 16x16 = 256 amostras cobrem
     todos eles com folga, e custa nada num alvo de 1x1. */
  float peak = 0.0;
  float lod = max(uMaxLod - 4.0, 0.0);
  for(int j=0;j<16;j++){
    for(int i=0;i<16;i++){
      vec2 uv = (vec2(float(i), float(j)) + 0.5)*0.0625;
      peak = max(peak, dot(textureLod(uHdr, uv, lod).rgb, W));
    }
  }
  float mean = dot(textureLod(uHdr, vec2(0.5), uMaxLod).rgb, W);
  float lum = max(mix(mean*3.0, peak, 0.8), 1e-7);

  float prev = max(texture(uPrev, vec2(0.5)).r, 1e-7);
  // adaptacao em espaco logaritmico (como a resposta do olho)
  float l = exp(mix(log(prev), log(lum), clamp(uRate, 0.0, 1.0)));
  fragColor = vec4(l, l, l, 1.0);
}
`;

export const COMPOSITE_FS = /* glsl */`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uHdr;
uniform sampler2D uBloom;
uniform sampler2D uAdapt;

uniform float uExposure;
uniform int   uAutoExposure;
uniform float uAutoKey;
uniform float uMaxExposure;
uniform float uBloomStrength;
uniform float uVignette;
uniform float uContrast;
uniform float uSaturation;
uniform int   uTonemap;        // 0 = ACES, 1 = Reinhard estendido, 2 = linear (cientifico)
uniform float uMotionBlur;
uniform vec2  uMotionVec;
uniform vec2  uResolution;
uniform float uFrame;

/* Mapeamento do ladrilho para o quadro completo (identidade fora da exportacao).
   O bloom vem de um render de quadro inteiro em baixa resolucao: ele e um
   filtro largo e de baixa frequencia, entao calcula-lo em escala reduzida e
   correto E evita costuras entre ladrilhos. A vinheta tambem precisa da
   coordenada global, senao cada ladrilho ganharia a sua. */
uniform vec2 uFrameUvScale;
uniform vec2 uFrameUvOffset;

/* ACES filmico (aproximacao de Narkowicz 2015) */
vec3 acesFilm(vec3 x){
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x*(a*x + b))/(x*(c*x + d) + e), 0.0, 1.0);
}

vec3 reinhardExt(vec3 x, float wp){
  return (x*(1.0 + x/(wp*wp)))/(1.0 + x);
}

vec3 linearToSrgbP(vec3 c){
  c = max(c, vec3(0.0));
  return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
}

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx)*0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y)*p3.z);
}

void main(){
  vec3 hdr = texture(uHdr, vUv).rgb;

  // motion blur opcional (borra ao longo da velocidade angular da camera)
  if(uMotionBlur > 0.001){
    vec2 v = uMotionVec*uMotionBlur;
    float len = length(v);
    if(len > 0.0004){
      vec3 acc = hdr;
      float w = 1.0;
      for(int i=1;i<8;i++){
        float f = float(i)/7.0;
        vec2 off = v*(f - 0.5);
        float wi = 1.0 - f*0.55;
        acc += texture(uHdr, vUv + off).rgb*wi;
        w += wi;
      }
      hdr = acc/w;
    }
  }

  /* Exposicao automatica com TETO.
     A medicao expoe pelo objeto mais brilhante em quadro — o que e certo
     quando ha um assunto (disco, planeta, aglomerado). Sem assunto, porem,
     ela continuaria subindo ate transformar o campo estelar vazio num borrao
     branco. O teto e calculado na CPU a partir do piso de brilho do ceu, de
     modo que o espaco vazio nunca passe de um cinza bem escuro. */
  float exposure = uExposure;
  if(uAutoExposure == 1){
    float avg = max(texture(uAdapt, vec2(0.5)).r, 1e-6);
    exposure = clamp(exposure*uAutoKey/avg, 1e-4, uMaxExposure);
  }

  vec2 guv = vUv*uFrameUvScale + uFrameUvOffset;   // uv no quadro completo

  vec3 c = hdr*exposure;
  c += texture(uBloom, guv).rgb*uBloomStrength;

  // saturacao e contraste (usados sobretudo pelo modo cinematografico)
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation);
  c = max(c, vec3(0.0));

  if(uTonemap == 0)      c = acesFilm(c);
  else if(uTonemap == 1) c = reinhardExt(c, 4.0);
  else                   c = clamp(c, 0.0, 1.0);

  if(uContrast != 1.0){
    c = clamp((c - 0.5)*uContrast + 0.5, 0.0, 1.0);
  }

  if(uVignette > 0.0){
    vec2 q = (guv - 0.5)*vec2(uResolution.x/uResolution.y, 1.0);
    float v = 1.0 - uVignette*dot(q, q)*0.55;
    c *= clamp(v, 0.0, 1.0);
  }

  c = linearToSrgbP(c);

  // dithering: mata o banding nos gradientes escuros do espaco
  float d = (hash12(gl_FragCoord.xy + uFrame*0.017) - 0.5)/255.0;
  c += d;

  fragColor = vec4(c, 1.0);
}
`;
