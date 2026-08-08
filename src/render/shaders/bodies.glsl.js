/**
 * Corpos locais (estrelas, planetas, luas, objetos compactos) resolvidos por
 * interseccao analitica raio-esfera.
 *
 * Por que esferas analiticas e nao malhas: o raio que sai do buraco negro ja
 * esta curvado. Testando os corpos ao longo do raio JA DEFLETIDO, os planetas
 * e estrelas do sistema tambem sofrem lente gravitacional — inclusive imagens
 * multiplas — sem nenhum truque de tela.
 *
 * Iluminacao: apenas fontes reais (estrelas da lista). Nao ha luz ambiente.
 * Sombras astronomicas (eclipses) vem de raios de sombra contra as esferas.
 *
 * FIDELIDADE:
 *   [EXATO]      geometria, fases planetarias, eclipses, lei do inverso do
 *                quadrado, cor estelar por temperatura (locus planckiano).
 *   [APROXIMADO] escurecimento de limbo, espalhamento atmosferico
 *                (aproximacao analitica de camada unica).
 *   [VISUAL]     relevo procedural, bandas de gigantes gasosos, coroa.
 */

export const BODIES_GLSL = /* glsl */`

#define MAX_BODIES 20

uniform int   uBodyCount;
uniform vec4  uBodyPos[MAX_BODIES];    // xyz = posicao relativa a camera (unid. de corpo), w = raio
uniform vec4  uBodyA[MAX_BODIES];      // x = tipo, y = temperatura K, z = luminosidade L/Lsun, w = semente
uniform vec4  uBodyB[MAX_BODIES];      // xyz = cor base/albedo, w = espessura de atmosfera (fracao do raio)
uniform vec4  uBodyC[MAX_BODIES];      // xyz = eixo de rotacao, w = fase de rotacao
uniform float uAUinUnits;              // 1 UA em unidades de corpo
uniform float uBodyLightGain;

/* tipos */
#define BT_STAR    0
#define BT_ROCKY   1
#define BT_GAS     2
#define BT_COMPACT 3
#define BT_MOON    4

struct BodyHit {
  bool  hit;
  int   idx;
  float t;
  vec3  pos;      // ponto de impacto relativo a camera
  vec3  nrm;
};

/* Interseccao com todos os corpos; devolve o mais proximo dentro de tMax */
BodyHit intersectBodies(vec3 ro, vec3 rd, float tMax){
  BodyHit H;
  H.hit = false; H.idx = -1; H.t = tMax; H.pos = vec3(0.0); H.nrm = vec3(0.0);
  for(int i=0;i<MAX_BODIES;i++){
    if(i >= uBodyCount) break;
    vec3 ce = uBodyPos[i].xyz;
    float ra = uBodyPos[i].w;
    vec2 tt = sphereIntersect(ro, rd, ce, ra);
    if(tt.x > tt.y) continue;
    float t = (tt.x > 0.0) ? tt.x : tt.y;
    if(t <= 0.0 || t >= H.t) continue;
    H.hit = true; H.idx = i; H.t = t;
    H.pos = ro + rd*t;
    H.nrm = normalize(H.pos - ce);
  }
  return H;
}

/* true se algo bloqueia o caminho ate a fonte de luz (eclipse) */
float shadowFactor(vec3 p, vec3 ldir, float ldist, int selfIdx, int lightIdx){
  float s = 1.0;
  for(int i=0;i<MAX_BODIES;i++){
    if(i >= uBodyCount) break;
    if(i == selfIdx || i == lightIdx) continue;
    vec2 tt = sphereIntersect(p, ldir, uBodyPos[i].xyz, uBodyPos[i].w);
    if(tt.x > tt.y) continue;
    if(tt.y > 0.0 && tt.x < ldist){
      // penumbra suave: quanto o disco do ocultador cobre a linha de visada
      float mid = clamp(0.5*(max(tt.x,0.0) + min(tt.y,ldist)), 0.0, ldist);
      vec3 q = p + ldir*mid;
      float d = length(q - uBodyPos[i].xyz);
      s *= smoothstep(uBodyPos[i].w*0.98, uBodyPos[i].w*1.06, d);
    }
  }
  return clamp(s, 0.0, 1.0);
}

/* rotaciona o ponto de superficie para o referencial do corpo (rotacao propria) */
vec3 surfaceCoord(vec3 n, vec3 axis, float phase){
  vec3 ax = normalize(axis);
  return rotationFromAxisAngle(ax, -phase)*n;
}

/* ---------------- superficies procedurais ---------------- */

vec3 rockySurface(vec3 sp, vec3 base, float seed, out float rough, out float specular){
  vec3 q = sp*2.2 + seed;
  float cont = fbm(q, 6, 2.1, 0.55);
  float detail = fbm(q*7.5 + 3.0, 5, 2.3, 0.5);
  float h = cont*0.72 + detail*0.28;

  float seaLevel = 0.47;
  float land = smoothstep(seaLevel, seaLevel + 0.035, h);

  // oceano
  vec3 ocean = vec3(0.015, 0.055, 0.13)*mix(0.6, 1.0, detail);
  // continentes: deserto -> vegetacao -> rocha alta
  vec3 low  = base*vec3(0.85, 0.80, 0.62);
  vec3 mid  = base*vec3(0.45, 0.62, 0.36);
  vec3 high = base*vec3(0.55, 0.52, 0.48);
  float e = smoothstep(seaLevel, 0.78, h);
  vec3 ground = mix(low, mid, smoothstep(0.05, 0.45, e));
  ground = mix(ground, high, smoothstep(0.55, 0.95, e));

  // calotas polares
  float lat = abs(sp.z);
  float ice = smoothstep(0.72, 0.90, lat + fbm(q*4.0, 3, 2.2, 0.5)*0.10);
  vec3 col = mix(ocean, ground, land);
  col = mix(col, vec3(0.90, 0.94, 0.98), ice*mix(0.55, 1.0, land));

  rough = mix(0.15, 0.95, land);
  specular = (1.0 - land)*0.55;   // so o oceano reflete
  return col;
}

vec3 gasSurface(vec3 sp, vec3 base, float seed, float phase){
  float lat = sp.z;
  // bandas zonais com cisalhamento
  float bands = sin(lat*13.0 + fbm(sp*3.0 + seed, 4, 2.2, 0.5)*3.5);
  float turb = fbm(vec3(sp.xy*4.0, lat*9.0) + seed*1.7, 5, 2.3, 0.55);
  float t = 0.5 + 0.5*bands;
  vec3 c1 = base*vec3(1.15, 1.02, 0.82);
  vec3 c2 = base*vec3(0.60, 0.52, 0.44);
  vec3 col = mix(c2, c1, t*0.7 + turb*0.35);

  // tempestades ovais
  float storm = 0.0;
  for(int i=0;i<3;i++){
    float fi = float(i);
    vec3 h = hash33(vec3(seed*3.1 + fi*7.7, 2.0, 5.0));
    float slat = (h.x - 0.5)*1.2;
    float slon = h.y*TAU;
    vec3 sc = vec3(cos(slat)*cos(slon), cos(slat)*sin(slon), sin(slat));
    float ang = acos(clamp(dot(sp, sc), -1.0, 1.0));
    float R = 0.06 + h.z*0.10;
    storm += exp(-(ang*ang)/(R*R))*(0.5 + h.z);
  }
  col = mix(col, base*vec3(1.4, 0.72, 0.52), clamp(storm*0.55, 0.0, 0.8));
  return col;
}

/* Coroa/limbo estelar: granulacao + escurecimento de limbo */
vec3 starSurface(vec3 sp, float T, float seed, float mu){
  float gran = worley(sp*22.0 + seed);
  float sup  = fbm(sp*9.0 + seed*2.3, 4, 2.2, 0.55);
  float mott = 0.86 + 0.30*gran + 0.16*sup;
  // escurecimento de limbo (lei linear, u = 0.6)
  float limb = 1.0 - 0.6*(1.0 - clamp(mu, 0.0, 1.0));
  vec3 col = blackbodyRGB(T);
  // manchas mais frias
  float spots = smoothstep(0.78, 0.94, fbm(sp*5.0 + 31.0, 4, 2.4, 0.5));
  col = mix(col, blackbodyRGB(T*0.80), spots*0.5);
  return col*mott*limb;
}

/* ---------------- sombreamento completo ---------------- */

vec3 shadeBody(BodyHit H, vec3 ro, vec3 rd){
  int i = H.idx;
  int type = int(uBodyA[i].x + 0.5);
  float T = uBodyA[i].y;
  float seed = uBodyA[i].w;
  vec3 base = uBodyB[i].xyz;
  float atmoH = uBodyB[i].w;
  vec3 n = H.nrm;
  float mu = max(0.0, dot(n, -rd));

  /* --- estrelas e objetos compactos: emissao propria --- */
  if(type == BT_STAR || type == BT_COMPACT){
    vec3 sp = surfaceCoord(n, uBodyC[i].xyz, uBodyC[i].w);
    vec3 col = starSurface(sp, T, seed, mu);
    // brilho absoluto proporcional a sigma T^4 (normalizado ao Sol)
    float rel = T/5772.0;
    float bright = rel*rel*rel*rel;
    if(type == BT_COMPACT) bright *= 0.35;   // area minuscula, evita estourar
    return col*bright*uBodyLightGain;
  }

  /* --- corpos iluminados --- */
  vec3 sp = surfaceCoord(n, uBodyC[i].xyz, uBodyC[i].w);
  float rough = 0.8, spec = 0.0;
  vec3 albedo;
  if(type == BT_GAS)      albedo = gasSurface(sp, base, seed, uBodyC[i].w);
  else if(type == BT_MOON){
    float rr, ss;
    albedo = rockySurface(sp*1.6, base*0.75, seed, rr, ss)*0.7;
    rough = 0.95; spec = 0.0;
  }
  else                    albedo = rockySurface(sp, base, seed, rough, spec);

  // nuvens (rochosos com atmosfera)
  float cloud = 0.0;
  if(type == BT_ROCKY && atmoH > 0.0005){
    vec3 cq = sp*3.4 + vec3(uBodyC[i].w*0.35, 0.0, 0.0) + seed*2.0;
    cloud = smoothstep(0.52, 0.80, fbm(cq, 5, 2.35, 0.55));
    albedo = mix(albedo, vec3(0.95), cloud*0.85);
    spec *= (1.0 - cloud);
  }

  vec3 radiance = vec3(0.0);
  vec3 atmoGlow = vec3(0.0);

  for(int j=0;j<MAX_BODIES;j++){
    if(j >= uBodyCount) break;
    if(int(uBodyA[j].x + 0.5) != BT_STAR && int(uBodyA[j].x + 0.5) != BT_COMPACT) continue;
    float lum = uBodyA[j].z;
    if(lum <= 0.0) continue;

    vec3 lv = uBodyPos[j].xyz - H.pos;
    float ld = length(lv);
    if(ld < 1e-6) continue;
    vec3 ldir = lv/ld;

    // irradiancia em "constantes solares": (L/Lsun)/(d/UA)^2
    float dAU = ld/max(uAUinUnits, 1e-6);
    float irr = lum/max(dAU*dAU, 1e-12);
    if(irr < 1e-6) continue;

    float ndl = dot(n, ldir);
    if(ndl <= 0.0) continue;

    float sh = shadowFactor(H.pos + n*(uBodyPos[i].w*1e-4), ldir, ld, i, j);
    if(sh <= 0.001) continue;

    vec3 lcol = blackbodyRGB(uBodyA[j].y);

    // difuso lambertiano
    radiance += albedo*lcol*(irr*ndl*sh*INV_PI);

    // especular (oceanos / topo de nuvens)
    if(spec > 0.001){
      vec3 hv = normalize(ldir - rd);
      float sp2 = pow(max(dot(n, hv), 0.0), mix(24.0, 190.0, 1.0 - rough));
      radiance += lcol*(irr*sp2*spec*sh*0.06);
    }

    // atmosfera: espalhamento no limbo + crepusculo
    if(atmoH > 0.0005){
      float rim = pow(1.0 - mu, 3.0);
      vec3 atmoCol = (type == BT_GAS) ? base*vec3(1.1,1.0,0.9)
                                      : vec3(0.30, 0.52, 1.00);
      float fwd = pow(max(dot(-rd, ldir), 0.0), 3.0);
      atmoGlow += atmoCol*irr*sh*(rim*(0.35 + 0.9*ndl) + fwd*0.12)*atmoH*22.0;
    }
  }

  return (radiance + atmoGlow)*uBodyLightGain;
}

/* Halo atmosferico visto contra o espaco (o raio passa raspando o corpo) */
vec3 atmosphereHalo(vec3 ro, vec3 rd, float tMax){
  vec3 acc = vec3(0.0);
  for(int i=0;i<MAX_BODIES;i++){
    if(i >= uBodyCount) break;
    float atmoH = uBodyB[i].w;
    if(atmoH < 0.0005) continue;
    int type = int(uBodyA[i].x + 0.5);
    if(type == BT_STAR || type == BT_COMPACT) continue;

    float ra = uBodyPos[i].w;
    float Ra = ra*(1.0 + atmoH);
    vec2 tt = sphereIntersect(ro, rd, uBodyPos[i].xyz, Ra);
    if(tt.x > tt.y || tt.y < 0.0) continue;
    vec2 ts = sphereIntersect(ro, rd, uBodyPos[i].xyz, ra);
    float t0 = max(tt.x, 0.0);
    float t1 = (ts.x > ts.y) ? min(tt.y, tMax) : min(ts.x, tMax);
    if(t1 <= t0) continue;

    vec3 mid = ro + rd*(0.5*(t0 + t1));
    float dc = length(mid - uBodyPos[i].xyz);
    float dens = exp(-(dc - ra)/max(Ra - ra, 1e-6)*3.0);
    float path = (t1 - t0)/max(Ra - ra, 1e-6);

    vec3 lit = vec3(0.0);
    for(int j=0;j<MAX_BODIES;j++){
      if(j >= uBodyCount) break;
      int tj = int(uBodyA[j].x + 0.5);
      if(tj != BT_STAR && tj != BT_COMPACT) continue;
      float lum = uBodyA[j].z;
      if(lum <= 0.0) continue;
      vec3 lv = uBodyPos[j].xyz - mid;
      float ld = length(lv);
      float dAU = ld/max(uAUinUnits, 1e-6);
      float irr = lum/max(dAU*dAU, 1e-12);
      float ndl = max(dot(normalize(mid - uBodyPos[i].xyz), lv/ld), 0.0);
      lit += blackbodyRGB(uBodyA[j].y)*irr*ndl;
    }
    vec3 tint = (int(uBodyA[i].x + 0.5) == BT_GAS)
              ? uBodyB[i].xyz : vec3(0.28, 0.50, 1.00);
    acc += tint*lit*dens*path*atmoH*3.0;
  }
  return acc*uBodyLightGain;
}
`;
