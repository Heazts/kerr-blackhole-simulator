/**
 * Biblioteca GLSL compartilhada: ruido, cor, corpo negro, utilidades.
 * Injetada por concatenacao em todos os programas (ver ShaderLib.js).
 */

export const COMMON_GLSL = /* glsl */`
#define PI   3.141592653589793
#define TAU  6.283185307179586
#define INV_PI 0.3183098861837907

/* ---------------- hashes ---------------- */
float hash11(float p){ p = fract(p*0.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash13(vec3 p){
  p = fract(p*0.1031);
  p += dot(p, p.zyx+31.32);
  return fract((p.x+p.y)*p.z);
}
vec3 hash33(vec3 p){
  p = vec3(dot(p,vec3(127.1,311.7,74.7)),
           dot(p,vec3(269.5,183.3,246.1)),
           dot(p,vec3(113.5,271.9,124.6)));
  return fract(sin(p)*43758.5453123);
}
vec2 hash23(vec3 p){
  p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), p.z);
  return fract(sin(p.xy)*43758.5453123);
}

/* ---------------- ruido ---------------- */
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x);
  f = f*f*(3.0-2.0*f);
  float n000 = hash13(i+vec3(0,0,0)), n100 = hash13(i+vec3(1,0,0));
  float n010 = hash13(i+vec3(0,1,0)), n110 = hash13(i+vec3(1,1,0));
  float n001 = hash13(i+vec3(0,0,1)), n101 = hash13(i+vec3(1,0,1));
  float n011 = hash13(i+vec3(0,1,1)), n111 = hash13(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y),
             mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y), f.z);
}

float fbm(vec3 p, int octaves, float lac, float gain){
  float a = 0.5, s = 0.0, n = 0.0;
  for(int i=0;i<8;i++){
    if(i>=octaves) break;
    s += a*vnoise(p); n += a;
    p *= lac; a *= gain;
  }
  return s/max(n,1e-5);
}

/* ruido "billowy" para plasma e nuvens */
float turbulence(vec3 p, int octaves, float lac, float gain){
  float a = 0.5, s = 0.0, n = 0.0;
  for(int i=0;i<8;i++){
    if(i>=octaves) break;
    s += a*abs(vnoise(p)*2.0-1.0); n += a;
    p *= lac; a *= gain;
  }
  return s/max(n,1e-5);
}

/* ruido cristalino (Worley/celular) para granulacao estelar */
float worley(vec3 p){
  vec3 i = floor(p), f = fract(p);
  float d = 1e9;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g = vec3(float(x),float(y),float(z));
    vec3 o = hash33(i+g);
    d = min(d, length(g+o-f));
  }
  return d;
}

/* ---------------- cor ---------------- */

/* Cromaticidade do locus planckiano — aproximacao de Kim et al. (2002).
   Igual a implementacao JS em RelativitySystem.js (mesma fisica nos dois lados). */
vec2 planckianXY(float T){
  T = clamp(T, 1667.0, 25000.0);
  float t1 = 1.0/T, t2 = t1*t1, t3 = t2*t1;
  float x = (T < 4000.0)
    ? (-0.2661239e9*t3 - 0.2343589e6*t2 + 0.8776956e3*t1 + 0.179910)
    : (-3.0258469e9*t3 + 2.1070379e6*t2 + 0.2226347e3*t1 + 0.240390);
  float y;
  if(T < 2222.0)      y = -1.1063814*x*x*x - 1.34811020*x*x + 2.18555832*x - 0.20219683;
  else if(T < 4000.0) y = -0.9549476*x*x*x - 1.37418593*x*x + 2.09137015*x - 0.16748867;
  else                y =  3.0817580*x*x*x - 5.87338670*x*x + 3.75112997*x - 0.37001483;
  return vec2(x,y);
}

vec3 xyToLinearRGB(vec2 xy){
  float Y = 1.0;
  float X = (Y/max(xy.y,1e-4))*xy.x;
  float Z = (Y/max(xy.y,1e-4))*(1.0-xy.x-xy.y);
  vec3 c = vec3(
     3.2404542*X - 1.5371385*Y - 0.4985314*Z,
    -0.9692660*X + 1.8760108*Y + 0.0415560*Z,
     0.0556434*X - 0.2040259*Y + 1.0572252*Z);
  float m = min(c.r, min(c.g, c.b));
  if(m < 0.0) c -= m;                 // dessatura em vez de recortar
  return c / max(max(c.r,max(c.g,c.b)), 1e-4);
}

/* Cor normalizada de um corpo negro. Acima de 25000 K continuamos a
   deslocar suavemente para o azul-violeta (o locus real satura). */
vec3 blackbodyRGB(float T){
  vec3 c = xyToLinearRGB(planckianXY(T));
  if(T > 25000.0){
    float k = clamp(log2(T/25000.0)*0.16, 0.0, 0.55);
    c = mix(c, vec3(0.62,0.72,1.0), k);
  }
  return c;
}

vec3 srgbToLinear(vec3 c){
  return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045, c));
}
vec3 linearToSrgb(vec3 c){
  c = max(c, vec3(0.0));
  return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c));
}
float luminance(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }

/* falsa cor didatica: mapeia log(intensidade) numa rampa de alto contraste */
vec3 falseColor(float t){
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.02,0.00,0.12);
  vec3 c1 = vec3(0.35,0.02,0.55);
  vec3 c2 = vec3(0.95,0.20,0.15);
  vec3 c3 = vec3(1.00,0.78,0.20);
  vec3 c4 = vec3(0.85,1.00,1.00);
  if(t<0.25) return mix(c0,c1,t/0.25);
  if(t<0.50) return mix(c1,c2,(t-0.25)/0.25);
  if(t<0.75) return mix(c2,c3,(t-0.50)/0.25);
  return mix(c3,c4,(t-0.75)/0.25);
}

/* ---------------- geometria ---------------- */

/* Interseccao raio-esfera. Retorna vec2(tNear,tFar); x>y => sem hit. */
vec2 sphereIntersect(vec3 ro, vec3 rd, vec3 ce, float ra){
  vec3 oc = ro - ce;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - ra*ra;
  float h = b*b - c;
  if(h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2(-b-h, -b+h);
}

mat3 rotationFromAxisAngle(vec3 ax, float ang){
  float s = sin(ang), c = cos(ang), t = 1.0-c;
  return mat3(
    t*ax.x*ax.x+c,      t*ax.x*ax.y+s*ax.z, t*ax.x*ax.z-s*ax.y,
    t*ax.x*ax.y-s*ax.z, t*ax.y*ax.y+c,      t*ax.y*ax.z+s*ax.x,
    t*ax.x*ax.z+s*ax.y, t*ax.y*ax.z-s*ax.x, t*ax.z*ax.z+c);
}

/* direcao -> UV equirretangular (polo em +Z, compativel com o mundo equatorial) */
vec2 dirToEquirect(vec3 d){
  return vec2(atan(d.y, d.x)*(0.5/PI) + 0.5, acos(clamp(d.z,-1.0,1.0))*INV_PI);
}
vec3 equirectToDir(vec2 uv){
  float phi = (uv.x-0.5)*TAU;
  float th  = uv.y*PI;
  float s = sin(th);
  return vec3(s*cos(phi), s*sin(phi), cos(th));
}

/* dithering ordenado para matar banding em gradientes escuros */
float bayer(vec2 p){
  vec2 f = fract(p*0.5);
  float v = 0.0;
  v += step(0.5,f.x)*0.5;
  v += step(0.5,f.y)*0.25;
  vec2 g = fract(p*0.25);
  v += step(0.5,g.x)*0.125;
  v += step(0.5,g.y)*0.0625;
  return v;
}
`;
