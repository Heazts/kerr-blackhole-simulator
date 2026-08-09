/**
 * Shader principal: monta camera -> aberracao -> geodesica de Kerr ->
 * corpos locais -> ceu, e devolve radiancia HDR linear.
 *
 * Ordem fisica das operacoes (importa!):
 *   1. direcao do pixel no referencial PROPRIO da camera
 *   2. aberracao relativistica  -> direcao no referencial local estatico/ZAMO
 *   3. integracao da geodesica nula de Kerr (referencial do buraco negro)
 *   4. corpos locais e ceu, ao longo do raio JA DEFLETIDO
 *   5. deslocamentos de frequencia: gravitacional (1/E) e Doppler da nave (D)
 */

export const MAIN_FS = /* glsl */`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

out vec4 fragColor;

uniform vec2  uResolution;   // resolucao da imagem COMPLETA (nao do ladrilho)
uniform vec2  uTileOffset;   // deslocamento deste ladrilho, em pixels
uniform float uTime;
uniform float uFrame;
uniform int   uTemporalJitter;

// camera
uniform vec3  uCamRight, uCamUp, uCamFwd;    // base ortonormal no referencial do mundo
uniform float uTanHalfFov;
uniform float uAspect;

// buraco negro
uniform int   uBHActive;
uniform mat3  uBHtoWorld;      // referencial do buraco negro -> mundo
uniform mat3  uWorldToBH;
uniform vec3  uCamPosRg;       // camera relativa ao BN, em r_g, referencial do BN
uniform float uRgInUnits;      // 1 r_g em unidades de corpo
uniform vec3  uBHPosUnits;     // centro do BN relativo a camera, unidades de corpo, mundo

// observador
uniform vec3  uBetaZamo;       // v/c medido pela tetrade ZAMO local
uniform mat3  uZamoToWorld;    // eixos espaciais ZAMO -> mundo
uniform int   uAberrationOn;
uniform int   uCamDopplerOn;

// ceu
uniform sampler2D uSkyTex;
uniform float uSkyBoost;
uniform float uSkyRotation;

// auxilios visuais
uniform int   uMarkers;
uniform float uPhotonR;        // r_ph em r_g
uniform float uIscoR;
uniform float uErgoR;

__COMMON__
__SKY_SHARP__
__KERR__
__BODIES__

/* Tinta espectral aproximada para um deslocamento de frequencia s.
   [APROXIMACAO] trata o espectro de fundo como corpo negro de 6000 K. */
vec3 shiftTint(float s){
  if(abs(s - 1.0) < 0.0025) return vec3(1.0);
  vec3 a = blackbodyRGB(6000.0);
  vec3 b = blackbodyRGB(clamp(6000.0*s, 700.0, 60000.0));
  return b/max(a, vec3(1e-3));
}

/* Aberracao relativistica da linha de visada — EXATO (rel. restrita).
   cos(psi_s) = (cos(psi_o) - beta)/(1 - beta cos(psi_o)) */
vec3 aberrate(vec3 n, vec3 bv, out float dopp){
  float b = length(bv);
  dopp = 1.0;
  if(b < 1e-9) return n;
  b = min(b, 0.9999999);
  vec3 u = bv/length(bv);
  float mu = clamp(dot(n, u), -1.0, 1.0);
  float gam = inversesqrt(1.0 - b*b);
  if(uCamDopplerOn == 1) dopp = gam*(1.0 + b*mu);      // nu_obs/nu_fonte
  if(uAberrationOn == 0) return n;
  float muS = (mu - b)/(1.0 - b*mu);
  vec3 perp = n - u*mu;
  float lp = length(perp);
  if(lp < 1e-7) return u*sign(muS);
  return normalize(u*muS + (perp/lp)*sqrt(max(0.0, 1.0 - muS*muS)));
}

vec3 sampleSky(vec3 d){
  vec3 dd = d;
  if(uSkyRotation != 0.0){
    float c = cos(uSkyRotation), s = sin(uSkyRotation);
    dd = vec3(c*d.x - s*d.y, s*d.x + c*d.y, d.z);
  }
  vec2 uv = dirToEquirect(dd);
  vec3 bg = texture(uSkyTex, uv).rgb;
  return (bg + sharpStars(dd))*uSkyBoost;
}

void main(){
  /* Coordenada de pixel na imagem COMPLETA. Ao exportar em alta resolucao a
     cena e renderizada em ladrilhos: o alvo tem o tamanho do ladrilho, mas o
     raio precisa ser calculado como se fosse o quadro inteiro. Como cada raio
     e independente dos vizinhos, o tracado geodesico e perfeitamente
     ladrilhavel — nao ha costura possivel. */
  vec2 px = gl_FragCoord.xy + uTileOffset;
  // uv.y percorre [-1, +1] na altura da tela, de modo que
  // tan(FOV_vertical/2) = uTanHalfFov exatamente.
  vec2 uv = (px - 0.5*uResolution)/uResolution.y*2.0;

  float jitter = bayer(px);
  if(uTemporalJitter == 1) jitter += hash13(vec3(px, uFrame))*0.25;
  jitter = fract(jitter);

  // 1. raio no referencial proprio da camera
  vec3 rdCam = normalize(uCamFwd + uTanHalfFov*(uv.x*uCamRight + uv.y*uCamUp));

  // 2. aberracao no mesmo referencial ortonormal em que beta foi medido.
  // Aplicar RR diretamente aos eixos cartesianos de coordenada perto de Kerr
  // misturaria uma velocidade fisica com uma base que nao e localmente inercial.
  float camDopp;
  vec3 rdZamo = transpose(uZamoToWorld)*rdCam;
  vec3 rd = uZamoToWorld*aberrate(rdZamo, uBetaZamo, camDopp);

  vec3 color = vec3(0.0);
  float transmit = 1.0;
  vec3 emission = vec3(0.0);
  float skyShift = 1.0;
  vec3 ro = vec3(0.0);          // origem em unidades de corpo, relativa a camera
  vec3 rdOut = rd;
  bool captured = false;
  float minR = 1e9;
  float steps = 0.0;

  // distancia ate a esfera de integracao (para testar corpos ANTES do BN)
  float tEntry = 1e30;

  if(uBHActive == 1){
    vec3 roRg = uCamPosRg;
    vec3 rdRg = uWorldToBH*rd;
    float rCam = length(roRg);
    float tca = -dot(roRg, rdRg);
    if(rCam > uRIntegrate){
      if(tca > 0.0){
        vec3 pca = roRg + rdRg*tca;
        float dca = length(pca);
        if(dca < uRIntegrate){
          tEntry = max(tca - sqrt(max(0.0, uRIntegrate*uRIntegrate - dca*dca)), 0.0)*uRgInUnits;
        }
      }
    } else {
      // camera dentro da esfera de integracao: corpos a frente sao testados
      // ate a aproximacao maxima, que e onde o raio "vira".
      tEntry = (tca > 0.0) ? tca*uRgInUnits : uREscape*uRgInUnits;
    }
  }

  // 3a. corpos entre a camera e o buraco negro
  BodyHit near = intersectBodies(vec3(0.0), rd, tEntry);
  if(near.hit){
    color = shadeBody(near, vec3(0.0), rd);
    color += atmosphereHalo(vec3(0.0), rd, near.t);
    color *= shiftTint(camDopp);
    if(uCamDopplerOn == 1) color *= pow(camDopp, 4.0);
    fragColor = vec4(color, 1.0);
    return;
  }

  // 3b. geodesica
  if(uBHActive == 1){
    Trace T = traceKerr(uCamPosRg, uWorldToBH*rd, jitter);
    emission = T.emission;
    transmit = T.transmit;
    captured = (T.status == 1);
    minR = T.minR;
    steps = T.steps;
    skyShift = 1.0/max(T.E, 1e-4);      // blueshift gravitacional do ceu — EXATO
    if(!captured){
      rdOut = normalize(uBHtoWorld*T.exitDir);
      // Se o raio nunca entrou na esfera de integracao, a origem CONTINUA
      // sendo a camera. Reconstruir via (BN + posicao relativa ao BN) daria
      // cancelamento catastrofico em float32 quando o buraco negro esta a
      // milhoes de r_g de distancia — o erro chegaria a milhoes de metros.
      ro = (T.integrated == 1)
         ? uBHPosUnits + uBHtoWorld*(T.exitPos*uRgInUnits)
         : vec3(0.0);
    }
  } else {
    skyShift = 1.0;
  }

  // 4. fundo (corpos locais + ceu) ao longo do raio ja defletido
  vec3 background = vec3(0.0);
  if(!captured){
    BodyHit H = intersectBodies(ro, rdOut, 1e30);
    if(H.hit){
      background = shadeBody(H, ro, rdOut);
      background += atmosphereHalo(ro, rdOut, H.t);
    } else {
      background = sampleSky(rdOut);
      background += atmosphereHalo(ro, rdOut, 1e30);
    }
    // Blueshift gravitacional do fundo: a energia local do foton na camera e 1
    // e no infinito e E, entao nu_cam/nu_inf = 1/E.  I ~ nu^4 (Liouville).
    float sh = clamp(skyShift, 0.2, 6.0);
    background *= shiftTint(sh)*pow(sh, 4.0);
  }

  color = emission + background*transmit;

  // 5. Doppler da propria nave (transformacao de referencial no ponto)
  color *= shiftTint(camDopp);
  if(uCamDopplerOn == 1) color *= pow(clamp(camDopp, 0.05, 12.0), 4.0);

  // 6. auxilios visuais (nao fisicos, apenas didaticos)
  if(uMarkers == 1 && uBHActive == 1){
    float d = abs(minR - uPhotonR)/max(uPhotonR, 1e-3);
    if(d < 0.030){
      float k = 1.0 - d/0.030;
      color += vec3(0.25, 0.85, 1.0)*k*k*0.55;
    }
    float d2 = abs(minR - uIscoR)/max(uIscoR, 1e-3);
    if(d2 < 0.012){
      float k = 1.0 - d2/0.012;
      color += vec3(1.0, 0.62, 0.20)*k*k*0.28;
    }
    float d3 = abs(minR - uErgoR)/max(uErgoR, 1e-3);
    if(d3 < 0.010){
      float k = 1.0 - d3/0.010;
      color += vec3(0.75, 0.35, 1.0)*k*k*0.22;
    }
  }

  fragColor = vec4(max(color, vec3(0.0)), steps);
}
`;
