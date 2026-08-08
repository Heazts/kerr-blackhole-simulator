/**
 * Catalogo de estrelas brilhantes (subconjunto curado do Bright Star Catalogue).
 *
 * Formato: [nome, AR J2000 em graus, Dec J2000 em graus, magnitude V, indice B-V]
 * Precisao das coordenadas: ~0,05 grau — suficiente para reconhecer constelacoes
 * a olho nu, insuficiente para astrometria. As magnitudes e os B-V sao valores
 * tabelados arredondados.
 *
 * As estrelas sao desenhadas na esfera celeste de fundo, portanto a lente
 * gravitacional as distorce de verdade: perto do buraco negro voce ve
 * Orion esticada em arcos e imagens duplicadas de Sirius.
 */

export const BRIGHT_STARS = [
  ['Sirius',            101.287, -16.716, -1.46,  0.00],
  ['Canopus',            95.988, -52.696, -0.74,  0.15],
  ['Rigil Kentaurus',   219.902, -60.834, -0.27,  0.71],
  ['Arcturus',          213.915,  19.182, -0.05,  1.23],
  ['Vega',              279.234,  38.784,  0.03,  0.00],
  ['Capella',            79.172,  45.998,  0.08,  0.80],
  ['Rigel',              78.634,  -8.202,  0.13, -0.03],
  ['Procyon',           114.825,   5.225,  0.34,  0.42],
  ['Achernar',           24.429, -57.237,  0.46, -0.16],
  ['Betelgeuse',         88.793,   7.407,  0.50,  1.85],
  ['Hadar',             210.956, -60.373,  0.61, -0.23],
  ['Altair',            297.696,   8.868,  0.77,  0.22],
  ['Acrux',             186.650, -63.099,  0.77, -0.24],
  ['Aldebaran',          68.980,  16.509,  0.85,  1.54],
  ['Antares',           247.352, -26.432,  1.09,  1.83],
  ['Spica',             201.298, -11.161,  0.97, -0.23],
  ['Pollux',            116.329,  28.026,  1.14,  1.00],
  ['Fomalhaut',         344.413, -29.622,  1.16,  0.09],
  ['Deneb',             310.358,  45.280,  1.25,  0.09],
  ['Mimosa',            191.930, -59.689,  1.25, -0.24],
  ['Regulus',           152.093,  11.967,  1.35, -0.11],
  ['Adhara',            104.656, -28.972,  1.50, -0.21],
  ['Castor',            113.650,  31.888,  1.57,  0.03],
  ['Shaula',            263.402, -37.104,  1.62, -0.23],
  ['Gacrux',            187.791, -57.113,  1.63,  1.59],
  ['Bellatrix',          81.283,   6.350,  1.64, -0.22],
  ['Elnath',             81.573,  28.608,  1.65, -0.13],
  ['Miaplacidus',       138.300, -69.717,  1.67,  0.07],
  ['Alnilam',            84.053,  -1.202,  1.69, -0.18],
  ['Alnair',            332.058, -46.961,  1.74, -0.13],
  ['Alnitak',            85.190,  -1.943,  1.77, -0.20],
  ['Alioth',            193.507,  55.960,  1.77, -0.02],
  ['Dubhe',             165.932,  61.751,  1.79,  1.07],
  ['Mirfak',             51.081,  49.861,  1.79,  0.48],
  ['Wezen',             107.098, -26.393,  1.83,  0.67],
  ['Kaus Australis',    276.043, -34.385,  1.85, -0.03],
  ['Avior',             125.628, -59.509,  1.86,  1.20],
  ['Alkaid',            206.885,  49.313,  1.86, -0.19],
  ['Sargas',            264.330, -42.998,  1.87,  0.41],
  ['Menkalinan',         89.882,  44.947,  1.90,  0.08],
  ['Atria',             252.166, -69.028,  1.91,  1.44],
  ['Alhena',             99.428,  16.399,  1.93,  0.00],
  ['Peacock',           306.412, -56.735,  1.94, -0.12],
  ['Alsephina',         131.176, -54.709,  1.96,  0.04],
  ['Mirzam',             95.675, -17.956,  1.98, -0.24],
  ['Alphard',           141.897,  -8.659,  1.98,  1.44],
  ['Polaris',            37.955,  89.264,  1.98,  0.60],
  ['Hamal',              31.793,  23.462,  2.00,  1.15],
  ['Algieba',           154.993,  19.842,  2.08,  1.13],
  ['Diphda',             10.897, -17.987,  2.04,  1.02],
  ['Nunki',             283.816, -26.297,  2.05, -0.13],
  ['Menkent',           211.671, -36.370,  2.06,  1.01],
  ['Alpheratz',           2.097,  29.090,  2.06, -0.11],
  ['Mirach',             17.433,  35.621,  2.06,  1.58],
  ['Saiph',              86.939,  -9.670,  2.07, -0.17],
  ['Aldhanab',          340.667, -46.885,  2.07,  1.60],
  ['Kochab',            222.676,  74.156,  2.08,  1.47],
  ['Rasalhague',        263.734,  12.560,  2.08,  0.16],
  ['Almach',             30.975,  42.330,  2.10,  1.37],
  ['Algol',              47.042,  40.956,  2.12, -0.05],
  ['Denebola',          177.265,  14.572,  2.14,  0.09],
  ['Naos',              120.896, -40.003,  2.21, -0.27],
  ['Muhlifain',         190.379, -48.960,  2.20, -0.01],
  ['Aspidiske',         139.273, -59.275,  2.21,  0.18],
  ['Suhail',            136.999, -43.433,  2.21,  1.66],
  ['Alphecca',          233.672,  26.715,  2.22, -0.02],
  ['Mizar',             200.981,  54.926,  2.23,  0.06],
  ['Sadr',              305.557,  40.257,  2.23,  0.68],
  ['Eltanin',           269.152,  51.489,  2.23,  1.52],
  ['Mintaka',            83.002,  -0.299,  2.23, -0.18],
  ['Schedar',            10.127,  56.537,  2.24,  1.17],
  ['Caph',                2.294,  59.150,  2.28,  0.34],
  ['Dschubba',          240.083, -22.622,  2.29, -0.12],
  ['Larawag',           252.541, -34.293,  2.29,  1.14],
  ['Epsilon Centauri',  210.956, -53.466,  2.30, -0.22],
  ['Alpha Lupi',        220.482, -47.388,  2.30, -0.20],
  ['Eta Centauri',      218.877, -42.158,  2.31, -0.19],
  ['Merak',             165.460,  56.382,  2.37,  0.03],
  ['Izar',              221.247,  27.074,  2.35,  0.97],
  ['Enif',              326.046,   9.875,  2.39,  1.52],
  ['Girtab',            265.622, -39.030,  2.41, -0.20],
  ['Ankaa',               6.571, -42.306,  2.40,  1.09],
  ['Scheat',            345.944,  28.083,  2.42,  1.65],
  ['Sabik',             257.595, -15.725,  2.43,  0.06],
  ['Phecda',            178.458,  53.695,  2.44,  0.04],
  ['Aludra',            111.024, -29.303,  2.45, -0.08],
  ['Markab',            346.190,  15.205,  2.48, -0.04],
  ['Navi',               14.177,  60.717,  2.47, -0.15],
  ['Menkar',             45.570,   4.090,  2.53,  1.63],
  ['Zeta Ophiuchi',     249.290, -10.567,  2.56,  0.02],
  ['Acrab',             241.359, -19.805,  2.56, -0.07],
  ['Gienah',            183.952, -17.542,  2.59, -0.11],
  ['Zubeneschamali',    229.252,  -9.383,  2.61, -0.11],
  ['Unukalhai',         236.067,   6.426,  2.63,  1.17],
  ['Sheratan',           28.660,  20.808,  2.64,  0.13],
  ['Kraz',              188.597, -23.397,  2.65,  0.89],
  ['Tarazed',           296.565,  10.613,  2.72,  1.52],
  ['Alcyone',            56.871,  24.105,  2.87, -0.09],
  ['Albireo',           292.680,  27.960,  3.05,  1.09],
  ['Rasalgethi',        258.662,  14.390,  3.35,  1.44],
  ['Mira',               34.837,  -2.978,  3.50,  1.42],
];

/* ------------------------------------------------------------------ */
/*  Coordenadas galacticas (IAU 1958, epoca J2000)                     */
/* ------------------------------------------------------------------ */

const D2R = Math.PI / 180;

/** Direcao cartesiana equatorial a partir de (AR, Dec) em graus */
export function radecToVector(raDeg, decDeg) {
  const ra = raDeg * D2R, dec = decDeg * D2R;
  const cd = Math.cos(dec);
  return [cd * Math.cos(ra), cd * Math.sin(ra), Math.sin(dec)];
}

/** Polo norte galactico e centro galactico em coordenadas equatoriais J2000 */
export const NGP = { ra: 192.85948, dec: 27.12825 };
export const GALACTIC_CENTER = { ra: 266.40510, dec: -28.93617 };

/**
 * Matriz 3x3 (column-major, compativel com mat3 do GLSL) que leva um vetor
 * do referencial equatorial J2000 para o referencial galactico.
 * Linhas = eixos galacticos expressos em componentes equatoriais.
 *
 * Devolve Float64Array: em float32 o arredondamento (~1e-7) explode ao passar
 * pelo asin perto do polo (erro de ate 0.03 grau). Para a GPU converta com
 * `new Float32Array(m)` — la a precisao basta.
 */
export function equatorialToGalacticMatrix() {
  const ez = radecToVector(NGP.ra, NGP.dec);                 // polo norte galactico
  let ex = radecToVector(GALACTIC_CENTER.ra, GALACTIC_CENTER.dec);
  // ortogonaliza ex contra ez (Gram-Schmidt)
  const d = ex[0] * ez[0] + ex[1] * ez[1] + ex[2] * ez[2];
  ex = [ex[0] - d * ez[0], ex[1] - d * ez[1], ex[2] - d * ez[2]];
  const nx = Math.hypot(...ex);
  ex = ex.map((v) => v / nx);
  const ey = [
    ez[1] * ex[2] - ez[2] * ex[1],
    ez[2] * ex[0] - ez[0] * ex[2],
    ez[0] * ex[1] - ez[1] * ex[0],
  ];
  // g = M * d  com as linhas de M sendo ex, ey, ez  =>  column-major:
  return new Float64Array([
    ex[0], ey[0], ez[0],
    ex[1], ey[1], ez[1],
    ex[2], ey[2], ez[2],
  ]);
}

/** Converte (AR, Dec) em graus para (l, b) galacticos em graus */
export function radecToGalactic(raDeg, decDeg) {
  const m = equatorialToGalacticMatrix();
  const v = radecToVector(raDeg, decDeg);
  const g = [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
  const b = Math.asin(Math.max(-1, Math.min(1, g[2]))) / D2R;
  let l = Math.atan2(g[1], g[0]) / D2R;
  if (l < 0) l += 360;
  return { l, b };
}

/* ------------------------------------------------------------------ */
/*  Campo estelar procedural                                           */
/* ------------------------------------------------------------------ */

import { makeRNG, gaussian } from '../core/MathUtils.js';

/**
 * Gera um campo de estrelas de fundo com distribuicao PLAUSIVEL:
 *   - concentracao exponencial no plano galactico (escala de altura ~ 3 graus
 *     para a populacao fina, ~ 20 graus para a espessa)
 *   - excesso na direcao do centro galactico
 *   - funcao de luminosidade log N(m) ~ 0.6 m (contagens em ceu homogeneo,
 *     modificada pela geometria de disco)
 *   - distribuicao de B-V dominada por anas M/K, com cauda azul de tipo O/B
 *
 * @returns {{dirs: Float32Array, magbv: Float32Array, count: number}}
 */
const MAG_LIMIT = 9.0;   // limite de magnitude do campo procedural

export function generateStarField(count = 90000, seed = 20240817) {
  const rng = makeRNG(seed);
  const galMat = equatorialToGalacticMatrix();
  // inversa = transposta (matriz ortogonal): galactico -> equatorial
  const dirs = new Float32Array(count * 3);
  const magbv = new Float32Array(count * 2);

  let n = 0;
  let guard = 0;
  while (n < count && guard < count * 40) {
    guard++;
    // sorteia em coordenadas galacticas
    const l = rng() * 2 * Math.PI;
    // populacao fina x espessa
    const thin = rng() < 0.68;
    const h = thin ? 0.055 : 0.30;
    let b = gaussian(rng, 0, h);
    if (Math.abs(b) > Math.PI / 2) continue;

    // excesso na direcao do centro galactico
    const towardCenter = 0.5 + 0.5 * Math.cos(l);
    if (rng() > 0.25 + 0.75 * Math.pow(towardCenter, 1.6)) continue;

    /* Magnitude aparente seguindo N(<m) ~ 10^{0.6 m}:
         m = m_lim + log10(u)/0.6,  u uniforme em (0,1]
       A maioria das estrelas cai PERTO do limite (fracas), com uma cauda fina
       de brilhantes — como no ceu real. As mais brilhantes que magnitude 3
       sao descartadas porque essas vem do catalogo de verdade. */
    const u = Math.max(rng(), 1e-9);
    const mag = MAG_LIMIT + Math.log10(u) / 0.6;
    if (mag < 3.0) continue;

    // indice de cor: mistura de populacoes
    const rc = rng();
    let bv;
    if (rc < 0.06) bv = gaussian(rng, -0.15, 0.12);      // O/B/A
    else if (rc < 0.24) bv = gaussian(rng, 0.45, 0.18);  // F/G
    else if (rc < 0.55) bv = gaussian(rng, 0.95, 0.22);  // K
    else if (rc < 0.94) bv = gaussian(rng, 1.42, 0.25);  // M
    else bv = gaussian(rng, 1.62, 0.30);                 // gigantes vermelhas
    bv = Math.max(-0.35, Math.min(1.95, bv));

    // galactico -> equatorial (transposta de galMat, column-major)
    const cb = Math.cos(b);
    const gx = cb * Math.cos(l), gy = cb * Math.sin(l), gz = Math.sin(b);
    const x = galMat[0] * gx + galMat[1] * gy + galMat[2] * gz;
    const y = galMat[3] * gx + galMat[4] * gy + galMat[5] * gz;
    const z = galMat[6] * gx + galMat[7] * gy + galMat[8] * gz;

    dirs[n * 3] = x; dirs[n * 3 + 1] = y; dirs[n * 3 + 2] = z;
    magbv[n * 2] = mag; magbv[n * 2 + 1] = bv;
    n++;
  }

  return { dirs: dirs.subarray(0, n * 3), magbv: magbv.subarray(0, n * 2), count: n };
}

/** Estrelas de catalogo empacotadas para a GPU */
export function packCatalog() {
  const n = BRIGHT_STARS.length;
  const dirs = new Float32Array(n * 3);
  const magbv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const [, ra, dec, v, bv] = BRIGHT_STARS[i];
    const d = radecToVector(ra, dec);
    dirs[i * 3] = d[0]; dirs[i * 3 + 1] = d[1]; dirs[i * 3 + 2] = d[2];
    magbv[i * 2] = v; magbv[i * 2 + 1] = bv;
  }
  return { dirs, magbv, count: n };
}
