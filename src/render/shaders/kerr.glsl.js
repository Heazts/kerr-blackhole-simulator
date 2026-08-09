/**
 * Integrador de geodesicas nulas de Kerr na GPU + disco de acrecao volumetrico.
 *
 * Mesma formulacao hamiltoniana de src/physics/KerrGeodesic.js:
 *   H = (1/2) g^{mu nu} p_mu p_nu = 0
 *   p_t = -E e p_phi = L sao constantes EXATAS (metrica estacionaria e axissimetrica)
 *   estado integrado: y = (r, theta, p_r, p_theta); phi e t por quadratura
 *
 * Unidades geometrizadas G = c = M = 1 (comprimentos em r_g).
 *
 * FIDELIDADE:
 *   [EXATO]      metrica de Kerr, equacoes de movimento, constantes de movimento,
 *                fator de redshift g de materia em orbita circular, captura no
 *                horizonte, sombra, esfera de fotons, imagens multiplas, aneis
 *                de Einstein, arraste de referencial, beaming (potencia g^3 dl).
 *   [APROXIMADO] perfil de temperatura do disco (Shakura-Sunyaev newtoniano),
 *                Omega kepleriana usada tambem fora do plano equatorial exato,
 *                opacidade cinza, deflexao 4M/b para raios distantes.
 *   [VISUAL]     turbulencia, bracos espirais, jatos, falsa cor educacional.
 */

export const KERR_GLSL = /* glsl */`

uniform float uSpin;          // a* adimensional
uniform float uRHorizon;      // r_+ em r_g
uniform float uRIntegrate;    // raio da esfera de integracao numerica
uniform float uREscape;       // raio de escape
uniform int   uMaxSteps;
uniform float uStepScale;
uniform int   uLensingMode;   // 0 = espaco plano (comparacao), 1 = geodesica completa

// disco
uniform int   uDiskOn;
uniform int   uDiskModel;           // 0 fino, 1 NT, 2 RIAF, 3 cinematico
uniform int   uDiskBand;            // 0 bol., 1 radio, 2 optico, 3 X, 4 EHT 230 GHz
uniform float uDiskIn, uDiskOut;   // r_g
uniform float uDiskH;              // H/R
uniform float uDiskDensity;
uniform float uDiskTpeak;          // K
uniform float uDiskFnorm;          // 1/f_max do perfil radial
uniform float uNtFlux[64];         // perfil Page-Thorne normalizado
uniform float uNtLogMin, uNtLogMax;
uniform float uDiskTurb;
uniform float uDiskEmisSlope;   // expoente do brilho superficial ~ r^-p
uniform float uDiskTime;
uniform int   uDiskPrograde;
uniform float uDiskBrightness;
uniform int   uColorMode;          // 0 = fisico, 1 = educacional (falsa cor)

// jatos
uniform int   uJetsOn;
uniform float uJetPower, uJetOpening, uJetLength;

// efeitos relativisticos selecionaveis
uniform int uDopplerOn, uBeamingOn, uRedshiftOn;

/* ---------------- metrica ---------------- */

void kerrAux(float r, float th, out float S, out float D, out float A, out float s2){
  float ct = cos(th), st = sin(th);
  s2 = st*st;
  float a2 = uSpin*uSpin;
  S = r*r + a2*ct*ct;
  D = r*r - 2.0*r + a2;
  float P = r*r + a2;
  A = P*P - a2*D*s2;
}

/* Lado direito das equacoes de Hamilton.
   y = (r, theta, p_r, p_theta) ; dphi por quadratura.
   O tempo de coordenada t tambem seria uma quadratura, mas nada no shader
   le esse valor — nao calcular economiza uma divisao por estagio de RK4,
   que sao 4 por passo e ate 320 passos por pixel. */
void kerrRHS(vec4 y, float E, float L, out vec4 dy, out float dphi){
  float r = y.x, th = y.y, pr = y.z, pth = y.w;

  float ct = cos(th), st = sin(th);
  float s2 = st*st, c2 = ct*ct;
  // Piso em sin(theta): as coordenadas de Boyer-Lindquist sao singulares no
  // eixo de rotacao (g^{phiphi} ~ 1/sin^2). O piso limita o erro a fotons que
  // passam a menos de 1e-3 rad do eixo — invisivel — e evita a explosao
  // numerica de dp_theta/dlambda ~ L^2/sin^3(theta).
  float s2s = max(s2, 1e-6);
  float a  = uSpin, a2 = a*a;
  float r2 = r*r;
  float S = r2 + a2*c2;
  float D = r2 - 2.0*r + a2;
  float P = r2 + a2;
  float A = P*P - a2*D*s2;
  float SD = S*D;

  /* Reciprocos calculados UMA vez.
     A forma ingenua desta funcao faz 14 divisoes; como SD2 = SD^2,
     S2 = S^2 e Den2 = SD^2 s^4, todas derivam de tres inversos.
     Divisao e das operacoes mais caras da GPU e esta funcao roda
     4 vezes por passo, ate 260 passos, em cada pixel. */
  float invS   = 1.0/S;
  float invD   = 1.0/D;
  float invs2s = 1.0/s2s;
  float invSD  = invS*invD;
  float invSD2 = invSD*invSD;
  float invS2  = invS*invS;
  float invDen2 = invSD2*invs2s*invs2s;

  float itp = -2.0*a*r*invSD;
  float ipp = (D - a2*s2s)*invSD*invs2s;
  float irr = D*invS;

  dy.x = irr*pr;
  dy.y = invS*pth;
  dphi = -itp*E + ipp*L;

  // derivadas analiticas de g^{mu nu} (identicas as de KerrMetric.js)
  float sc = st*ct;
  float dS_dr = 2.0*r;
  float dS_dh = -2.0*a2*sc;
  float dD_dr = 2.0*r - 2.0;
  float dA_dr = 4.0*r*P - a2*s2*dD_dr;
  float dA_dh = -2.0*a2*D*sc;
  float dSD_dr = dS_dr*D + S*dD_dr;
  float dSD_dh = dS_dh*D;

  float dtt_r = -(dA_dr*SD - A*dSD_dr)*invSD2;
  float dtt_h = -(dA_dh*SD - A*dSD_dh)*invSD2;
  float dtp_r = -2.0*a*(SD - r*dSD_dr)*invSD2;
  float dtp_h =  2.0*a*r*dSD_dh*invSD2;

  float N   = D - a2*s2s;
  float Den = SD*s2s;
  float dpp_r = (dD_dr*Den - N*(dSD_dr*s2s))*invDen2;
  float dpp_h = ((-2.0*a2*sc)*Den - N*(dSD_dh*s2s + SD*2.0*sc))*invDen2;

  float drr_r = (dD_dr*S - D*dS_dr)*invS2;
  float drr_h = (-D*dS_dh)*invS2;
  float dhh_r = -dS_dr*invS2;
  float dhh_h = -dS_dh*invS2;

  float E2 = E*E, EL = E*L, L2 = L*L, pr2 = pr*pr, pth2 = pth*pth;
  dy.z = -0.5*(dtt_r*E2 - 2.0*dtp_r*EL + dpp_r*L2 + drr_r*pr2 + dhh_r*pth2);
  dy.w = -0.5*(dtt_h*E2 - 2.0*dtp_h*EL + dpp_h*L2 + drr_h*pr2 + dhh_h*pth2);
}

/* ---------------- conversoes BL <-> pseudo-cartesiano ---------------- */
/* Mapa esferoidal oblato (mesmo das coordenadas de Kerr-Schild). */

vec3 blToXYZ(float r, float th, float ph){
  float R = sqrt(r*r + uSpin*uSpin);
  float st = sin(th);
  return vec3(R*st*cos(ph), R*st*sin(ph), r*cos(th));
}

void xyzToBL(vec3 p, out float r, out float th, out float ph){
  float a2 = uSpin*uSpin;
  float rho2 = dot(p,p);
  float d = rho2 - a2;
  float r2 = 0.5*(d + sqrt(max(0.0, d*d + 4.0*a2*p.z*p.z)));
  r = sqrt(max(r2, 1e-8));
  th = acos(clamp(p.z/r, -1.0, 1.0));
  ph = atan(p.y, p.x);
}

/* Triade ZAMO normalizada, em componentes pseudo-cartesianas.
   [APROXIMACAO] o alinhamento angular tem erro O(r_g/r); as magnitudes
   fisicas continuam exatas porque vem da metrica. */
void zamoBasisXYZ(float r, float th, float ph, out vec3 er, out vec3 eh, out vec3 ep){
  float R = sqrt(r*r + uSpin*uSpin);
  float st = sin(th), ct = cos(th), cp = cos(ph), sp = sin(ph);
  er = normalize(vec3((r/R)*st*cp, (r/R)*st*sp, ct));
  eh = normalize(vec3(R*ct*cp, R*ct*sp, -r*st));
  ep = vec3(-sp, cp, 0.0);
}

/* Normas dos vetores da base coordenada (para reconstruir dx/dlambda) */
void basisNorms(float r, float th, out float nr, out float nh, out float np){
  float R = sqrt(r*r + uSpin*uSpin);
  float st = sin(th), ct = cos(th);
  nr = sqrt((r*r/(R*R))*st*st + ct*ct);
  nh = sqrt(R*R*ct*ct + r*r*st*st);
  np = R*st;
}

/* ---------------- disco de acrecao ---------------- */

/* Omega kepleriana equatorial de Kerr — EXATO */
float keplerOmega(float rho){
  float s = (uDiskPrograde == 1) ? 1.0 : -1.0;
  return s / (pow(max(rho,1e-3), 1.5) + s*uSpin);
}

/* g = nu_obs/nu_emit para materia em orbita circular equatorial — EXATO.
   Reune num unico numero: redshift gravitacional + Doppler orbital +
   arraste de referencial. */
float diskRedshift(float r, float th, float rho, float E, float L){
  float Om = keplerOmega(rho);
  float ct = cos(th), st = sin(th);
  float s2 = st*st;
  float a = uSpin, a2 = a*a;
  float S = r*r + a2*ct*ct;
  float D = r*r - 2.0*r + a2;
  float A = (r*r+a2)*(r*r+a2) - a2*D*s2;
  float gtt = -(1.0 - 2.0*r/S);
  float gtp = -2.0*a*r*s2/S;
  float gpp = (A/S)*s2;
  float den = -(gtt + 2.0*Om*gtp + Om*Om*gpp);
  if(den <= 1e-6) return 0.0;
  float ut = inversesqrt(den);
  float dd = ut*(E - Om*L);
  return (dd > 1e-6) ? 1.0/dd : 0.0;
}

/* Redshift gravitacional puro (materia estatica) — usado quando o usuario
   desliga o Doppler para isolar o efeito gravitacional. */
float staticRedshift(float r, float th){
  float S = r*r + uSpin*uSpin*cos(th)*cos(th);
  return sqrt(max(0.0, 1.0 - 2.0*r/S));
}

/* Perfil radial de temperatura efetiva (Shakura-Sunyaev, torque nulo em r_in) */
float ntFlux(float rho){
  float x = clamp((log(max(rho, 1e-6)) - uNtLogMin)/max(uNtLogMax-uNtLogMin, 1e-6), 0.0, 1.0)*63.0;
  int i = int(floor(x));
  int j = min(i + 1, 63);
  return mix(uNtFlux[i], uNtFlux[j], fract(x));
}

float diskFlux(float rho){
  if(rho <= uDiskIn) return 0.0;
  float x = uDiskIn/rho;
  float f = x*x*x*(1.0 - sqrt(x));
  if(uDiskModel == 1) return ntFlux(rho);
  if(uDiskModel == 2) return pow(x, 2.5);
  return max(f,0.0)*uDiskFnorm;
}

float diskTemp(float rho){
  float f = diskFlux(rho);
  if(uDiskModel == 2) return 1.0e10*pow(max(rho/uDiskIn, 1.0), -0.5);
  return uDiskTpeak*pow(max(f,0.0), 0.25);
}

/* Densidade do plasma em coordenadas cilindricas (rho, z, phi).
   A rotacao diferencial vem de graca: o ruido e amostrado no referencial
   co-rotante phi - Omega(rho) t, entao o cisalhamento e fisico. */
float diskDensity(float rho, float z, float phi, out float temp){
  temp = 0.0;
  if(rho < uDiskIn || rho > uDiskOut) return 0.0;
  float aspect = (uDiskModel == 2) ? max(uDiskH, 0.28) : uDiskH;
  float H = max(aspect*rho, 0.03);
  float vert = exp(-0.5*(z*z)/(H*H));
  if(vert < 0.0025) return 0.0;

  temp = diskTemp(rho);
  if(temp <= 0.0) return 0.0;

  float ang = phi - keplerOmega(rho)*uDiskTime;
  float lr = log(max(rho, 1e-3));
  vec3 q = vec3(cos(ang), sin(ang), 0.0)*(rho*0.5)
         + vec3(lr*2.6, ang*1.35, z/max(H,1e-3)*0.75);

  // 3+2 oitavas em vez de 4+3: cada oitava sao 8 hashes 3D, avaliadas em
  // dezenas de passos por pixel. A diferenca visual e imperceptivel.
  float t1 = turbulence(q*1.15, 3, 2.13, 0.55);
  float t2 = fbm(q*3.9 + vec3(11.0, 3.0, 7.0), 2, 2.4, 0.5);
  float spiral = 0.5 + 0.5*sin(ang*2.0 + lr*8.0 - uDiskTime*0.12);

  float visualTurb = (uDiskModel == 3) ? max(uDiskTurb, 1.25) : uDiskTurb;
  float d = mix(1.0, t1*1.45, 0.72*visualTurb);
  d *= mix(1.0, 0.55 + 0.95*t2, 0.45*uDiskTurb);
  d *= mix(1.0, 0.6 + 0.6*spiral, 0.30*uDiskTurb);

  d *= smoothstep(uDiskIn, uDiskIn*1.16 + 0.35, rho);          // borda interna afila
  d *= 1.0 - smoothstep(uDiskOut*0.70, uDiskOut, rho);          // borda externa esmaece
  d *= pow(uDiskIn/max(rho,1e-3), (uDiskModel == 2) ? 1.5 : 0.85);

  return max(d, 0.0)*vert*uDiskDensity;
}

/* Emissao do jato — modelo VISUAL com beaming qualitativo (Gamma ~ 5). */
vec3 jetEmission(float rho, float z, float phi, vec3 dir){
  float az = abs(z);
  if(az < uRHorizon*1.15 || az > uJetLength) return vec3(0.0);
  float w = max(0.4, az*tan(radians(uJetOpening)));
  float prof = exp(-(rho*rho)/(w*w));
  if(prof < 0.004) return vec3(0.0);

  float sgn = sign(z);
  float helix = 0.6 + 0.4*sin(phi*2.0 - sgn*az*0.32 + uDiskTime*0.7);
  float n = fbm(vec3(rho*cos(phi), rho*sin(phi), sgn*az*0.3 - uDiskTime*1.4)*1.4, 3, 2.2, 0.55);
  float dens = prof*helix*(0.3 + 0.9*n)*exp(-az/(uJetLength*0.42));

  float mu = clamp(dot(dir, vec3(0.0,0.0,sgn)), -1.0, 1.0);
  float beta = 0.98, gam = 5.03;
  float dop = 1.0/(gam*(1.0 - beta*mu));
  float boost = (uBeamingOn == 1) ? clamp(pow(dop, 3.0), 0.04, 60.0) : 1.0;

  vec3 col = mix(vec3(0.42,0.60,1.0), vec3(0.88,0.94,1.0), clamp(dop*0.3, 0.0, 1.0));
  return col*dens*boost*uJetPower*0.018;
}

/* ---------------- resultado do tracado ---------------- */

struct Trace {
  vec3  emission;    // radiancia acumulada (HDR linear)
  float transmit;    // transmitancia restante
  vec3  exitPos;     // posicao de saida em r_g (referencial do buraco negro)
  vec3  exitDir;     // direcao de saida normalizada
  int   status;      // 0 = escapou, 1 = capturado, 2 = passos esgotados
  int   integrated;  // 0 = raio essencialmente reto (nunca entrou na esfera)
  float minR;
  float steps;
  float E;           // -p_t conservado; 1/E e o blueshift gravitacional do ceu
};

/**
 * Traca um raio a partir da camera. ro/rd em r_g, no referencial alinhado
 * ao eixo de rotacao do buraco negro.
 */
Trace traceKerr(vec3 ro, vec3 rd, float jitter){
  Trace T;
  T.emission = vec3(0.0);
  T.transmit = 1.0;
  T.exitPos  = ro;
  T.exitDir  = rd;
  T.status   = 0;
  T.integrated = 0;
  T.minR     = 1e9;
  T.steps    = 0.0;
  T.E        = 1.0;

  float rCam = length(ro);

  /* --- fase 1: propagacao retilinea ate a esfera de integracao --- */
  if(rCam > uRIntegrate){
    float tca = -dot(ro, rd);
    vec3  pca = ro + rd*max(tca, 0.0);
    float dca = length(pca);
    if(tca <= 0.0 || dca >= uRIntegrate){
      // nunca chega perto o suficiente: deflexao de campo fraco 4M/b
      // [APROXIMACAO de 1a ordem; erro < 0.2% para b > 100 r_g]
      if(uLensingMode == 1 && tca > 0.0 && dca < uRIntegrate*60.0){
        vec3 n = normalize(pca);
        T.exitDir = normalize(rd - n*(4.0/max(dca, 1.0)));
      }
      T.minR = (tca > 0.0) ? dca : rCam;
      return T;   // integrated = 0: o chamador mantem a origem na camera
    }
    ro = ro + rd*max(tca - sqrt(max(0.0, uRIntegrate*uRIntegrate - dca*dca)), 0.0);
  }

  if(uLensingMode == 0){
    // modo comparativo "sem relatividade": so oclusao geometrica
    float tca = -dot(ro, rd);
    float dca = length(ro + rd*max(tca, 0.0));
    T.minR = (tca > 0.0) ? dca : length(ro);
    if(tca > 0.0 && dca < uRHorizon) T.status = 1;
    T.exitPos = ro; T.exitDir = rd;
    return T;
  }
  T.integrated = 1;

  /* --- fase 2: condicoes iniciais no referencial ZAMO --- */
  float r0, th0, ph0;
  xyzToBL(ro, r0, th0, ph0);
  vec3 er, eh, ep;
  zamoBasisXYZ(r0, th0, ph0, er, eh, ep);

  float S,D,A,s2; kerrAux(r0, th0, S, D, A, s2);
  float alpha = sqrt(max(1e-9, S*D/A));
  float omega = 2.0*uSpin*r0/A;
  float ber = sqrt(max(0.0, D/S));
  float beh = inversesqrt(S);
  float bep = sqrt(S/A)*inversesqrt(max(s2, 1e-9));

  float nr = dot(rd, er), nh = dot(rd, eh), np = dot(rd, ep);

  /* RAY TRACING REVERSO — o sinal aqui e fisica, nao convencao.
     O foton que CHEGA da linha de visada n tem momento espacial ao longo de
     -n:   p^mu = e_that^mu - n^i e_ihat^mu   (energia local unitaria).
     Sua historia passada sai integrando o parametro afim para TRAS (h < 0).

     Em Schwarzschild daria na mesma tracar +n para frente (t -> -t e simetria).
     Em KERR NAO DA: seria preciso inverter tambem phi, o que espelharia o
     arraste de referencial e trocaria de lado o Doppler do disco. */
  float kt  = 1.0/alpha;
  float kph = omega/alpha - np*bep;
  float kr  = -nr*ber;
  float kh  = -nh*beh;

  float gtt = -(1.0 - 2.0*r0/S);
  float gtp = -2.0*uSpin*r0*s2/S;
  float grr = S/D;
  float ghh = S;
  float gpp = (A/S)*s2;

  float E = -(gtt*kt + gtp*kph);      // -p_t  (conservado)
  float L =  (gtp*kt + gpp*kph);      //  p_phi (conservado)
  vec4 y = vec4(r0, th0, grr*kr, ghh*kh);
  float phi = ph0;
  T.E = E;

  /* --- fase 3: integracao RK4 adaptativa --- */
  float rp = uRHorizon*1.0008;
  vec3 prevDir = rd;
  int steps = 0;

  for(int i = 0; i < 2048; i++){
    if(i >= uMaxSteps){
      /* Orcamento esgotado. Um raio que gastou TODOS os passos e ainda esta
         na regiao da esfera de fotons esta espiralando numa orbita instavel:
         a probabilidade de escapar e desprezivel. Trata-lo como capturado e
         muito mais fiel do que amostrar o ceu na direcao tangencial em que
         ele parou — isso abria uma "mordida" brilhante na borda retrograda
         da sombra de Kerr, encolhendo-a de 113 px para 68 px no teste.
         A esfera de fotons nunca passa de 4 r_g, dai o limiar. */
      T.status = (y.x < max(8.0, 3.0*uRHorizon)) ? 1 : 2;
      break;
    }
    steps = i;

    float rr = y.x, th = y.y;
    if(rr <= rp){ T.status = 1; break; }
    if(rr >= uREscape){ T.status = 0; break; }
    T.minR = min(T.minR, rr);

    float sth = sin(th), cth = cos(th);
    float rho = rr*sth;          // raio cilindrico
    float zz  = rr*cth;          // altura

    /* Passo adaptativo (magnitude). Dois criterios:
         (a) h < 0.18 (r - r_+)   -> nunca salta por cima do horizonte
         (b) h < 0.010 r^2        -> deflexao por passo em ~0.02 rad
                                     (dalpha/dlambda ~ 2M/r^2)
       Longe domina (a): a luz e praticamente reta e da para avancar rapido.
       Perto domina (b), e ele NAO pode ser afrouxado: as orbitas de fotons
       sao instaveis, entao raios que rasam a esfera de fotons sao
       exponencialmente sensiveis ao erro de passo. Dobrar (b) para 0.018
       parece inocente e reduz a borda retrograda da sombra de Kerr (a*=0.95)
       de 113 px para 68 px — um erro de 40% que a imagem nao denuncia.
       O teste tools/rendercheck.mjs mede exatamente isso. */
    float dh = max(rr - uRHorizon, 1e-3);
    float h = min(0.18*dh, 0.010*rr*rr)*uStepScale;
    bool nearDisk = (uDiskOn == 1) && (rho > uDiskIn*0.7) && (rho < uDiskOut*1.3)
                    && (abs(zz) < max(uDiskH*rho, 0.06)*5.0);
    bool nearJet = (uJetsOn == 1) && (abs(zz) < uJetLength)
                   && (rho < max(1.0, abs(zz)*tan(radians(uJetOpening))*2.5));
    if(nearDisk) h = min(h, max(0.05, uDiskH*rho*0.8)*uStepScale);
    if(nearJet)  h = min(h, max(0.35, abs(zz)*0.09)*uStepScale);

    /* Limitador do eixo polar. Um foton com |L| pequeno mas nao nulo tem seu
       ponto de retorno em sin(theta_min) ~ |L|/sqrt(Q), arbitrariamente perto
       do eixo. Exigir que theta so possa se aproximar do eixo geometricamente
       (|dtheta| <= 0.15 sin(theta)) resolve esse retorno em qualquer escala e
       elimina a linha de artefato ao longo do eixo. */
    float Sig = rr*rr + uSpin*uSpin*cth*cth;
    float dThetaRate = abs(y.w)/max(Sig, 1e-6);
    h = min(h, 0.15*max(sth, 1e-3)/max(dThetaRate, 1e-9));

    h = clamp(h, 1e-5, 4.0*rr);
    if(i == 0) h *= (0.5 + 0.95*jitter);    // dithering entre pixels

    /* --- emissao volumetrica --- */
    if(T.transmit > 0.004){
      if(uDiskOn == 1 && rho > uDiskIn*0.9 && rho < uDiskOut*1.05){
        float temp;
        float dens = diskDensity(rho, zz, phi, temp);
        if(dens > 1e-4){
          float g;
          if(uDopplerOn == 1)      g = diskRedshift(rr, th, rho, E, L);
          else if(uRedshiftOn == 1) g = staticRedshift(rr, th);
          else                      g = 1.0;
          g = clamp(g, 0.0, 14.0);

          float Tobs = (uDopplerOn == 1 || uRedshiftOn == 1) ? temp*g : temp;
          float g3 = (uBeamingOn == 1) ? g*g*g : 1.0;

          /* Coeficientes no referencial comovel do fluido. O disco fino usa
             o fluxo superficial do modelo selecionado; RIAF usa a lei
             opticamente fina parametrica. O modo cinematico mantem o perfil
             livre r^-p e e rotulado como visual na interface. */
          float flux = diskFlux(rho);
          float j = (uDiskModel == 3)
            ? pow(max(uDiskIn/rho, 1e-6), uDiskEmisSlope)
            : max(flux, 1e-8);

          vec3 col;
          if(uDiskBand == 1){
            col = vec3(0.55, 0.72, 1.0);       // radio: falsa cor declarada
          }else if(uDiskBand == 3){
            col = vec3(0.58, 0.78, 1.0);       // raios X: falsa cor declarada
          }else if(uDiskBand == 4){
            col = vec3(1.0, 0.46, 0.08);       // paleta EHT: falsa cor
          }else if(uColorMode == 0){
            col = blackbodyRGB(max(Tobs, 700.0));
          }else{
            // [VISUAL] falsa cor: log T remapeado para contraste didatico
            float tt = clamp((log2(max(Tobs, 10.0)) - 9.0)/12.0, 0.0, 1.0);
            col = falseColor(tt);
          }

          /* Solucao formal por celula da transferencia covariante:
               d(I_nu/nu^3)/dlambda = j_nu/nu^2 - nu alpha_nu I_nu/nu^3.
             Para coeficientes constantes na celula,
               dI_obs = g^3 S_nu (1-exp(-dTau)).
             h/g aproxima o comprimento proprio percorrido no fluido porque
             E_emit/E_obs = 1/g. A geometria do plasma continua C (nao GRMHD). */
          float opacity = (uDiskModel == 2) ? 0.035 : ((uDiskModel == 3) ? 0.35 : 2.0);
          float dlFluid = h/max(g, 0.05);
          float dTau = clamp(opacity*dens*dlFluid, 0.0, 40.0);
          float absorbed = 1.0 - exp(-dTau);
          float source = j/max(opacity, 1e-5);
          T.emission += col*(g3*source*absorbed*uDiskBrightness)*T.transmit;
          T.transmit *= exp(-dTau);
        }
      }
      if(uJetsOn == 1){
        T.emission += jetEmission(rho, zz, phi, prevDir)*h*T.transmit;
      }
    }

    /* --- passo RK4, integrado para TRAS no parametro afim --- */
    vec4 ySafe = y; float phiSafe = phi;      // ponto de retorno se algo divergir
    float hb = -h;
    vec4 k1, k2, k3, k4; float q1, q2, q3, q4;
    kerrRHS(y,             E, L, k1, q1);
    kerrRHS(y + 0.5*hb*k1, E, L, k2, q2);
    kerrRHS(y + 0.5*hb*k2, E, L, k3, q3);
    kerrRHS(y + hb*k3,     E, L, k4, q4);

    vec4 dyAvg = (k1 + 2.0*k2 + 2.0*k3 + k4)/6.0;
    float dqAvg = (q1 + 2.0*q2 + 2.0*q3 + q4)/6.0;

    // Sentido em que o traco caminha (oposto ao momento do foton).
    // So o beaming do jato usa isso; reconstruir a triade ZAMO custa dois
    // normalize e quatro transcendentais POR PASSO, entao fica atras da
    // guarda em vez de rodar sempre.
    if(uJetsOn == 1){
      float bn_r, bn_h, bn_p;
      basisNorms(y.x, y.y, bn_r, bn_h, bn_p);
      vec3 e1, e2, e3;
      zamoBasisXYZ(y.x, y.y, phi, e1, e2, e3);
      vec3 v = e1*(dyAvg.x*bn_r) + e2*(dyAvg.y*bn_h) + e3*(dqAvg*bn_p);
      float lv = length(v);
      prevDir = (lv > 1e-9) ? -v/lv : prevDir;
    }

    y += hb*dyAvg;
    phi += hb*dqAvg;

    // Se o passo produziu algo invalido, volta ao ultimo estado bom e encerra:
    // melhor amostrar o ceu numa direcao ligeiramente aproximada do que
    // devolver NaN (que viraria um pixel preto no meio do campo estelar).
    if(!(y.x > 0.0) || isnan(y.y) || isnan(y.z) || isnan(y.w)){
      y = ySafe; phi = phiSafe;
      T.status = 2;
      break;
    }

    // reflexao no eixo de simetria (theta sai de [0, pi])
    if(y.y < 0.0){ y.y = -y.y; phi += PI; y.w = -y.w; }
    else if(y.y > PI){ y.y = 2.0*PI - y.y; phi += PI; y.w = -y.w; }
  }

  T.steps = float(steps);

  /* --- fase 4: reconstrucao da posicao/direcao de saida --- */
  if(T.status != 1){
    float rr = max(y.x, 1e-3);
    vec4 dy; float dph;
    kerrRHS(y, E, L, dy, dph);
    float bn_r, bn_h, bn_p;
    basisNorms(rr, y.y, bn_r, bn_h, bn_p);
    vec3 e1, e2, e3;
    zamoBasisXYZ(rr, y.y, phi, e1, e2, e3);
    vec3 v = e1*(dy.x*bn_r) + e2*(dy.y*bn_h) + e3*(dph*bn_p);
    T.exitPos = blToXYZ(rr, y.y, phi);
    float lv = length(v);
    // o traco caminha no sentido -p: e essa a direcao em que o ceu e amostrado
    T.exitDir = (lv > 1e-9) ? -v/lv : normalize(T.exitPos);
  }
  return T;
}
`;
