/**
 * SaveSystem — serializa o estado completo da sessao: configuracoes,
 * preset do buraco negro, posicao/velocidade/orientacao da nave e relogios.
 *
 * Salva em localStorage e exporta/importa JSON.
 */

import { Vec3, Quat } from './MathUtils.js';

const KEY = 'kerr-sim-save-v1';

export class SaveSystem {
  constructor(sim) { this.sim = sim; }

  capture() {
    const s = this.sim;
    const ship = s.ship;
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      settings: s.settings.toJSON(),
      preset: s.presetId,
      customBH: {
        massSun: s.blackHole.mass / 1.98847e30,
        spin: s.blackHole.spin,
        tiltDeg: s.blackHole.tiltDeg,
        eddingtonRatio: s.blackHole.eddingtonRatio,
        diskOuter: s.blackHole.diskOuter,
        diskThickness: s.blackHole.diskThickness,
        jetsEnabled: s.blackHole.jetsEnabled,
      },
      ship: {
        position: ship.position.toArray(),
        velocity: ship.velocity.toArray(),
        orientation: [ship.orientation.x, ship.orientation.y, ship.orientation.z, ship.orientation.w],
        properTime: ship.properTime,
      },
      time: {
        coordinate: s.time.coordinate,
        proper: s.time.proper,
        scale: s.time.scale,
      },
      universeTime: s.universe.time,
      mode: s.mode,
    };
  }

  restore(data) {
    if (!data || data.version !== 1) return false;
    const s = this.sim;
    s.settings.fromJSON(data.settings);
    if (data.preset) s.loadPreset(data.preset, { keepShip: true });
    if (data.customBH) s.blackHole.set({
      mass: data.customBH.massSun * 1.98847e30,
      spin: data.customBH.spin,
      tiltDeg: data.customBH.tiltDeg,
      eddingtonRatio: data.customBH.eddingtonRatio,
      diskOuter: data.customBH.diskOuter,
      diskThickness: data.customBH.diskThickness,
      jetsEnabled: data.customBH.jetsEnabled,
    });
    if (data.ship) {
      s.ship.position.copy(Vec3.fromArray(data.ship.position));
      s.ship.velocity.copy(Vec3.fromArray(data.ship.velocity));
      const q = data.ship.orientation;
      s.ship.orientation.copy(new Quat(q[0], q[1], q[2], q[3]));
      s.ship.properTime = data.ship.properTime ?? 0;
    }
    if (data.time) {
      s.time.coordinate = data.time.coordinate ?? 0;
      s.time.proper = data.time.proper ?? 0;
      s.time.scale = data.time.scale ?? 1;
    }
    if (typeof data.universeTime === 'number') {
      s.universe.time = data.universeTime;
      s.universe.updateOrbits(data.universeTime);
    }
    if (data.mode) s.setMode(data.mode);
    return true;
  }

  saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(this.capture())); return true; }
    catch (e) { console.warn('falha ao salvar:', e); return false; }
  }

  loadLocal() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return false;
      return this.restore(JSON.parse(raw));
    } catch (e) { console.warn('falha ao carregar:', e); return false; }
  }

  hasLocal() {
    try { return !!localStorage.getItem(KEY); } catch { return false; }
  }

  exportFile() {
    const blob = new Blob([JSON.stringify(this.capture(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kerr-sim-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  importFile() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'application/json';
      inp.onchange = async () => {
        const f = inp.files?.[0];
        if (!f) return resolve(false);
        try { resolve(this.restore(JSON.parse(await f.text()))); }
        catch { resolve(false); }
      };
      inp.click();
    });
  }
}
