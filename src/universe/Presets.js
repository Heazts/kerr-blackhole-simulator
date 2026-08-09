/**
 * Presets de buracos negros e cenas.
 *
 * Os valores de massa e spin dos objetos reais vem de medidas publicadas
 * (EHT 2019/2022, GRAVITY 2019/2020, Keck/UCLA). O spin de Sgr A* e de M87*
 * ainda tem incerteza grande — os valores aqui sao estimativas centrais
 * usadas como ponto de partida, nao medidas definitivas.
 */

import { C } from '../core/Constants.js';

export const BH_PRESETS = [
  {
    id: 'sgrA',
    name: 'Sagittarius A*',
    massSun: 4.297e6,
    spin: 0.90,
    eddingtonRatio: 1e-7,        // ridiculamente sub-Eddington (fluxo real)
    diskOuter: 22,
    diskThickness: 0.28,         // fluxo quente e inflado (RIAF), nao disco fino
    emisSlope: 1.6,              // emissividade rasa, tipica de RIAF
    jets: false,
    tiltDeg: 25,
    startDistanceRg: 220,
    note: 'Buraco negro central da Via Lactea, a 8,3 kpc. Massa medida por '
        + 'orbitas estelares (Keck/UCLA e GRAVITY). Acresce a ~1e-7 da taxa de '
        + 'Eddington: o disco real e um fluxo quente e tenue, nao um disco fino brilhante.',
  },
  {
    id: 'm87',
    name: 'M87*',
    massSun: 6.5e9,
    spin: 0.90,
    eddingtonRatio: 1e-5,
    diskOuter: 26,
    diskThickness: 0.24,
    emisSlope: 1.7,
    jets: true,
    jetPower: 1.6,
    tiltDeg: 17,
    startDistanceRg: 190,
    note: 'Primeiro buraco negro fotografado (EHT, 2019). O jato relativistico '
        + 'se estende por ~5 kpc. O horizonte tem cerca de 120 UA de raio: a '
        + 'orbita de Netuno caberia dentro dele com folga.',
  },
  {
    id: 'stellar10',
    name: '10 M☉ (estelar)',
    massSun: 10,
    spin: 0.70,
    eddingtonRatio: 0.30,
    diskOuter: 30,
    diskThickness: 0.05,
    jets: false,
    tiltDeg: 20,
    startDistanceRg: 60,
    note: 'Buraco negro de colapso estelar tipico. Horizonte de ~30 km. O disco '
        + 'chega a ~1e7 K e emite sobretudo em raios X — a cor visivel e apenas '
        + 'a cauda azul do espectro. As forcas de mare matam MUITO antes do horizonte.',
  },
  {
    id: 'stellar100',
    name: '100 M☉ (massa intermediaria)',
    massSun: 100,
    spin: 0.85,
    eddingtonRatio: 0.20,
    diskOuter: 30,
    diskThickness: 0.06,
    jets: false,
    tiltDeg: 18,
    startDistanceRg: 60,
    note: 'Faixa detectada pelo LIGO/Virgo em fusoes de buracos negros. '
        + 'Ainda letal por mare bem antes do horizonte.',
  },
  {
    id: 'smbh1e6',
    name: '1 000 000 M☉',
    massSun: 1e6,
    spin: 0.60,
    eddingtonRatio: 0.05,
    diskOuter: 24,
    diskThickness: 0.08,
    jets: false,
    tiltDeg: 30,
    startDistanceRg: 150,
    note: 'Supermassivo pequeno, tipico de galaxias ana. A partir daqui um '
        + 'humano consegue cruzar o horizonte sem ser espaguetificado no ato.',
  },
  {
    id: 'smbh1e9',
    name: '1 000 000 000 M☉',
    massSun: 1e9,
    spin: 0.95,
    eddingtonRatio: 0.10,
    diskOuter: 28,
    diskThickness: 0.09,
    jets: true,
    jetPower: 1.2,
    tiltDeg: 22,
    startDistanceRg: 160,
    note: 'Monstro de quasar. Horizonte de ~20 UA. A mare no horizonte e mais '
        + 'fraca que a da Lua sobre a Terra: da para atravessar sem sentir nada — '
        + 'e nunca mais voltar.',
  },
  {
    id: 'gargantua',
    name: 'Extremo (a* = 0,999)',
    massSun: 1e8,
    spin: 0.999,
    eddingtonRatio: 0.25,
    diskOuter: 22,
    diskThickness: 0.035,
    jets: false,
    tiltDeg: 6,
    startDistanceRg: 90,
    note: 'Kerr quase extremo. A ISCO progradadesce ate ~1,2 r_g, a eficiencia '
        + 'do disco passa de 30% e o arraste de referencial fica evidente: a '
        + 'sombra deixa de ser circular e "achata" de um lado.',
  },
  {
    id: 'schwarzschild',
    name: 'Schwarzschild (a* = 0)',
    massSun: 1e6,
    spin: 0.0,
    eddingtonRatio: 0.08,
    diskOuter: 26,
    diskThickness: 0.06,
    jets: false,
    tiltDeg: 24,
    startDistanceRg: 140,
    note: 'Sem rotacao. Serve de referencia: a sombra e um circulo perfeito de '
        + 'raio 3*sqrt(3) r_g = 5,196 r_g, a ISCO fica em 6 r_g e a esfera de '
        + 'fotons em 3 r_g. Nao ha ergosfera nem arraste.',
  },
];

export function presetById(id) {
  return BH_PRESETS.find((p) => p.id === id) ?? BH_PRESETS[0];
}

/** Converte um preset em parametros do construtor de BlackHole */
export function presetToBlackHoleParams(p) {
  return {
    id: p.id,
    name: p.name,
    mass: p.massSun * C.Msun,
    spin: p.spin,
    eddingtonRatio: p.eddingtonRatio,
    diskModel: p.diskModel ?? (p.eddingtonRatio < 1e-3 ? 'riaf' : 'nt'),
    diskOuter: p.diskOuter,
    diskThickness: p.diskThickness,
    emisSlope: p.emisSlope ?? 3.0,
    jetsEnabled: !!p.jets,
    jetPower: p.jetPower ?? 1,
    tiltDeg: p.tiltDeg ?? 0,
  };
}

/**
 * Perfis globais de simulacao.
 * REALISTIC: prioridade absoluta a fisica.
 * CINEMATIC: prioridade a estetica — declarado explicitamente na interface.
 */
export const PROFILES = {
  realistic: {
    label: 'REALISTIC PHYSICS MODE',
    note: 'Escalas, massas e brilhos fisicamente plausiveis. Todos os efeitos '
        + 'relativisticos ativos. Sem som no vacuo. Proporcoes astronomicas preservadas.',
    settings: {
      'disk.model': 'nt',
      'relativity.aberration': true,
      'relativity.doppler': true,
      'relativity.beaming': true,
      'relativity.redshift': true,
      'relativity.strength': 1.0,
      'physics.limitToC': true,
      'physics.gravityMode': '1pn',
      'render.colorMode': 0,
      'render.bloom': 0.30,
      'render.contrast': 1.0,
      'render.saturation': 1.0,
      'render.skyBoost': 1.0,
      'render.starDensity': 1.0,
      'render.diskBrightness': 1.0,
      'render.tonemap': 0,
      'render.vignette': 0.15,
      'audio.vacuumSilence': true,
      'sky.milkyWay': 1.0,
      'sky.nebula': 0.85,
    },
  },
  cinematic: {
    label: 'CINEMATIC MODE',
    note: 'PRIORIZA ESTETICA SOBRE PRECISAO. Nebulosas, disco, contraste, bloom '
        + 'e densidade estelar aumentados alem do fisicamente correto. Os numeros '
        + 'do painel cientifico continuam corretos — apenas a imagem e realcada.',
    settings: {
      'disk.model': 'cinematic',
      'relativity.aberration': true,
      'relativity.doppler': true,
      'relativity.beaming': true,
      'relativity.redshift': true,
      'relativity.strength': 1.0,
      'physics.limitToC': true,
      'physics.gravityMode': '1pn',
      'render.colorMode': 0,
      'render.bloom': 0.85,
      'render.contrast': 1.12,
      'render.saturation': 1.25,
      'render.skyBoost': 2.4,
      'render.starDensity': 2.2,
      'render.diskBrightness': 2.6,
      'render.tonemap': 0,
      'render.vignette': 0.35,
      'audio.vacuumSilence': true,
      'sky.milkyWay': 2.6,
      'sky.nebula': 3.2,
    },
  },
  educational: {
    label: 'MODO EDUCACIONAL',
    note: 'Falsa cor no disco para revelar a estrutura de temperatura, marcadores '
        + 'da esfera de fotons / ISCO / ergosfera e relogios comparativos ligados. '
        + 'As cores do disco NAO sao as cores reais.',
    settings: {
      'render.colorMode': 1,
      'render.markers': true,
      'ui.clocks': true,
      'render.diskBrightness': 1.4,
      'render.bloom': 0.35,
      'sky.milkyWay': 1.4,
    },
  },
};
