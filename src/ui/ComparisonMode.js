/**
 * ComparisonMode — tabela lado a lado dos presets.
 *
 * Todos os numeros vem de formulas FECHADAS e EXATAS da metrica de Kerr
 * (horizonte, sombra, ISCO, eficiencia) ou de relacoes exatas de
 * Schwarzschild (mare radial). Nada aqui e medido do render.
 */

import * as U from '../core/Units.js';
import { C } from '../core/Constants.js';

const $ = (id) => document.getElementById(id);

const COLUMNS = [
  { key: 'name',      label: 'Buraco negro', fmt: (r) => r.name, align: 'left' },
  { key: 'massSun',   label: 'Massa', fmt: (r) => `${U.sci(r.massSun, 3)} M☉` },
  { key: 'spin',      label: 'a*', fmt: (r) => r.spin.toFixed(3) },
  { key: 'rs',        label: 'r_s', fmt: (r) => U.length(r.rs) },
  { key: 'horizon',   label: 'Horizonte r₊', fmt: (r) => U.length(r.horizon) },
  { key: 'shadow',    label: 'Sombra (raio)', fmt: (r) => U.length(r.shadow) },
  { key: 'isco',      label: 'ISCO', fmt: (r) => `${r.isco.toFixed(2)} r_g` },
  { key: 'photon',    label: 'Esf. fotons', fmt: (r) => `${r.photon.toFixed(2)} r_g` },
  { key: 'efficiency', label: 'Eficiencia', fmt: (r) => `${(r.efficiency * 100).toFixed(1)} %` },
  { key: 'diskT',     label: 'T disco (pico)', fmt: (r) => `${U.sci(r.diskT, 3)} K` },
  { key: 'band',      label: 'Banda', fmt: (r) => r.band },
  { key: 'dilation30', label: 'dτ/dt @30 r_g', fmt: (r) => r.dilation30.toFixed(4) },
  { key: 'tidal30',   label: 'Mare @30 r_g (1,8 m)', fmt: (r) => fmtTidal(r.tidal30) },
  { key: 'spagRadius', label: 'Raio de espaguetificacao', fmt: (r) =>
      `${U.length(r.spagRadius)} ${r.spagOutside ? '⚠ fora' : '✓ dentro'}` },
  { key: 'orbitalPeriod', label: 'Periodo orbital @30 r_g', fmt: (r) => U.duration(r.orbitalPeriod) },
  { key: 'hawkingT',  label: 'T Hawking', fmt: (r) => `${U.sci(r.hawkingT, 2)} K` },
];

export class ComparisonMode {
  constructor(sim) {
    this.sim = sim;
    this.el = $('compare');
    this.host = $('compare-table');
    this.visible = false;
  }

  toggle() {
    this.visible = !this.visible;
    this.el?.classList.toggle('hidden', !this.visible);
    if (this.visible) this.render();
  }

  render() {
    if (!this.host) return;
    const rows = this.sim.buildComparison();
    const t = document.createElement('table');
    t.className = 'cmp';

    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    for (const c of COLUMNS) {
      const th = document.createElement('th');
      th.textContent = c.label;
      hr.appendChild(th);
    }
    thead.appendChild(hr);
    t.appendChild(thead);

    const tb = document.createElement('tbody');
    for (const r of rows) {
      const tr = document.createElement('tr');
      if (r.current) tr.style.background = 'rgba(87,183,255,.10)';
      for (const c of COLUMNS) {
        const td = document.createElement('td');
        td.textContent = c.fmt(r);
        if (c.key === 'spagRadius' && r.spagOutside) td.style.color = 'var(--warn)';
        if (c.key === 'spagRadius' && !r.spagOutside) td.style.color = 'var(--ok)';
        tr.appendChild(td);
      }
      tr.addEventListener('click', () => {
        if (r.id !== 'custom') this.sim.loadPreset(r.id);
      });
      tb.appendChild(tr);
    }
    t.appendChild(tb);

    this.host.innerHTML = '';
    this.host.appendChild(t);

    const note = document.createElement('p');
    note.className = 'note';
    note.innerHTML =
      'Leitura rapida: <b>o horizonte cresce linearmente com a massa, mas a mare cai com M²</b>. '
      + 'Por isso um buraco negro de 10 M☉ dilacera um corpo humano milhares de quilometros '
      + 'antes do horizonte, enquanto um de 10⁹ M☉ permite atravessar o horizonte sem sentir nada. '
      + 'Clique numa linha para carregar aquele preset.';
    this.host.appendChild(note);
  }
}

function fmtTidal(a) {
  const g = a / C.g0;
  if (g > 1e6) return `${U.sci(g, 2)} g`;
  if (g > 0.01) return `${g.toPrecision(3)} g`;
  return `${U.sci(a, 2)} m/s²`;
}
