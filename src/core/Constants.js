/**
 * Constantes fisicas (CODATA 2018 / IAU 2015) e escalas astronomicas.
 * Todo o simulador trabalha internamente em SI: metro, quilograma, segundo.
 * A conversao para outras unidades acontece somente na camada de apresentacao.
 */

export const C = {
  // --- fundamentais ---
  G: 6.67430e-11,              // m^3 kg^-1 s^-2
  c: 299792458,                // m/s (exato)
  c2: 299792458 ** 2,
  c3: 299792458 ** 3,
  c4: 299792458 ** 4,
  hbar: 1.054571817e-34,       // J s
  h: 6.62607015e-34,           // J s (exato)
  kB: 1.380649e-23,            // J/K (exato)
  sigmaSB: 5.670374419e-8,     // W m^-2 K^-4
  mp: 1.67262192369e-27,       // kg (proton)
  sigmaT: 6.6524587321e-29,    // m^2 (secao de choque de Thomson)
  b_wien: 2.897771955e-3,      // m K (lei do deslocamento de Wien)

  // --- astronomicas (IAU) ---
  Msun: 1.98847e30,            // kg
  Rsun: 6.957e8,               // m (raio solar nominal)
  Lsun: 3.828e26,              // W (luminosidade solar nominal)
  Tsun: 5772,                  // K (temperatura efetiva solar nominal)
  Mearth: 5.97217e24,          // kg
  Rearth: 6.3781e6,            // m (raio equatorial)
  Mjup: 1.89813e27,            // kg
  Rjup: 7.1492e7,              // m
  AU: 1.495978707e11,          // m (exato por definicao)
  ly: 9.4607304725808e15,      // m (exato: c * ano juliano)
  pc: 3.0856775814913673e16,   // m
  yr: 31557600,                // s (ano juliano)
  day: 86400,                  // s
  g0: 9.80665,                 // m/s^2 (gravidade padrao)
};

/** Raio gravitacional r_g = GM/c^2  [m] */
export const rGrav = (M) => (C.G * M) / C.c2;

/** Raio de Schwarzschild r_s = 2GM/c^2  [m] */
export const rSchwarzschild = (M) => (2 * C.G * M) / C.c2;

/** Luminosidade de Eddington para gas de hidrogenio ionizado [W] */
export const eddingtonLuminosity = (M) =>
  (4 * Math.PI * C.G * M * C.mp * C.c) / C.sigmaT;

/** Taxa de acrecao de Eddington para eficiencia radiativa eta [kg/s] */
export const eddingtonAccretionRate = (M, eta = 0.1) =>
  eddingtonLuminosity(M) / (eta * C.c2);

/** Temperatura de Hawking [K] (Schwarzschild) */
export const hawkingTemperature = (M) =>
  (C.hbar * C.c3) / (8 * Math.PI * C.G * M * C.kB);

/** Tempo de evaporacao de Hawking [s] (aproximacao padrao, so radiacao sem massa) */
export const hawkingEvaporationTime = (M) =>
  (5120 * Math.PI * C.G * C.G * M * M * M) / (C.hbar * C.c4);

/** Fatores de conversao de comprimento para a camada de UI */
export const LENGTH_UNITS = {
  m:  { name: 'm',  factor: 1 },
  km: { name: 'km', factor: 1e3 },
  Rs: { name: 'R☉', factor: C.Rsun },
  au: { name: 'UA', factor: C.AU },
  ly: { name: 'al', factor: C.ly },
  pc: { name: 'pc', factor: C.pc },
};

export const MASS_UNITS = {
  kg:    { name: 'kg',  factor: 1 },
  Mearth:{ name: 'M⊕',  factor: C.Mearth },
  Mjup:  { name: 'M♃',  factor: C.Mjup },
  Msun:  { name: 'M☉',  factor: C.Msun },
};

export const TIME_UNITS = {
  s:   { name: 's',   factor: 1 },
  min: { name: 'min', factor: 60 },
  h:   { name: 'h',   factor: 3600 },
  d:   { name: 'd',   factor: C.day },
  yr:  { name: 'a',   factor: C.yr },
  kyr: { name: 'ka',  factor: C.yr * 1e3 },
  Myr: { name: 'Ma',  factor: C.yr * 1e6 },
  Gyr: { name: 'Ga',  factor: C.yr * 1e9 },
};
