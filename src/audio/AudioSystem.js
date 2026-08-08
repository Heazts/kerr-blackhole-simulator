/**
 * AudioSystem — som SOMENTE por conducao estrutural.
 *
 * REGRA FISICA: o vacuo nao propaga som. Nada do que acontece fora do casco
 * produz audio. O que voce ouve e o que a estrutura da nave transmite ate a
 * cabine: motores, bombas, ventilacao, alarmes e radio (que e onda
 * eletromagnetica, nao acustica — por isso e a unica coisa "externa" audivel).
 *
 * Toda a sintese e feita com WebAudio; nao ha arquivos de audio.
 */

import { clamp } from '../core/MathUtils.js';

export class AudioSystem {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.ready = false;
    this.nodes = {};
    this.alarmOn = false;
    this._alarmTimer = 0;
  }

  /** WebAudio exige um gesto do usuario para iniciar */
  init() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this._buildGraph();
      this.ready = true;
      return true;
    } catch (e) {
      console.warn('audio indisponivel:', e);
      return false;
    }
  }

  _buildGraph() {
    const c = this.ctx;
    const master = c.createGain();
    master.gain.value = 0;
    master.connect(c.destination);

    // --- ruido de base: rumor estrutural (transmitido pelo casco) ---
    const noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < nd.length; i++) {
      const w = Math.random() * 2 - 1;
      // ruido rosa aproximado (filtro de Paul Kellet)
      b0 = 0.99765 * b0 + w * 0.0990460;
      b1 = 0.96300 * b1 + w * 0.2965164;
      b2 = 0.57000 * b2 + w * 1.0526913;
      nd[i] = (b0 + b1 + b2 + w * 0.1848) * 0.14;
    }

    const hum = c.createBufferSource();
    hum.buffer = noiseBuf;
    hum.loop = true;
    const humFilter = c.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 180;
    const humGain = c.createGain();
    humGain.gain.value = 0.35;
    hum.connect(humFilter).connect(humGain).connect(master);
    hum.start();

    // --- motor: dois osciladores + ruido filtrado ---
    const engGain = c.createGain();
    engGain.gain.value = 0;
    const osc1 = c.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 42;
    const osc2 = c.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 63;
    const engFilter = c.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 420;
    engFilter.Q.value = 3;
    const o1g = c.createGain(); o1g.gain.value = 0.5;
    const o2g = c.createGain(); o2g.gain.value = 0.2;
    osc1.connect(o1g).connect(engFilter);
    osc2.connect(o2g).connect(engFilter);

    const engNoise = c.createBufferSource();
    engNoise.buffer = noiseBuf;
    engNoise.loop = true;
    const engNoiseGain = c.createGain(); engNoiseGain.gain.value = 0.30;
    engNoise.connect(engNoiseGain).connect(engFilter);

    engFilter.connect(engGain).connect(master);
    osc1.start(); osc2.start(); engNoise.start();

    // --- alarme (tom pulsado) ---
    const alarmOsc = c.createOscillator();
    alarmOsc.type = 'square';
    alarmOsc.frequency.value = 740;
    const alarmGain = c.createGain();
    alarmGain.gain.value = 0;
    alarmOsc.connect(alarmGain).connect(master);
    alarmOsc.start();

    // --- radio: ruido de banda estreita, ocasional ---
    const radioGain = c.createGain();
    radioGain.gain.value = 0;
    const radioSrc = c.createBufferSource();
    radioSrc.buffer = noiseBuf;
    radioSrc.loop = true;
    const radioFilter = c.createBiquadFilter();
    radioFilter.type = 'bandpass';
    radioFilter.frequency.value = 1400;
    radioFilter.Q.value = 8;
    radioSrc.connect(radioFilter).connect(radioGain).connect(master);
    radioSrc.start();

    this.nodes = { master, humGain, humFilter, engGain, engFilter, osc1, osc2, alarmGain, alarmOsc, radioGain };
  }

  /**
   * @param {number} dt
   * @param {object} st  { throttle, accel, alerts, insideShip, mode, dilation }
   */
  update(dt, st) {
    if (!this.ready) return;
    const n = this.nodes;
    const on = this.settings.get('audio.enabled');
    const vol = this.settings.get('audio.volume');
    const t = this.ctx.currentTime;

    // Fora da nave (modo livre / camera em orbita) o observador esta no vacuo:
    // nao ha meio para propagar som, entao o audio simplesmente cessa.
    const target = (on && st.insideShip) ? vol : 0;
    n.master.gain.setTargetAtTime(target, t, 0.15);
    if (target <= 0.0001) return;

    // motor acompanha empuxo; a vibracao sobe com a aceleracao propria
    const th = clamp(st.throttle * (st.accel > 0 ? 1 : 0), 0, 1);
    n.engGain.gain.setTargetAtTime(th * 0.32, t, 0.08);
    n.engFilter.frequency.setTargetAtTime(220 + th * 900, t, 0.1);
    n.osc1.frequency.setTargetAtTime(38 + th * 26, t, 0.2);
    n.osc2.frequency.setTargetAtTime(57 + th * 41, t, 0.2);

    // rumor estrutural cresce com mare e aceleracao
    const stress = clamp(st.tidalStress ?? 0, 0, 1);
    n.humGain.gain.setTargetAtTime(0.20 + stress * 0.9 + th * 0.10, t, 0.2);
    n.humFilter.frequency.setTargetAtTime(120 + stress * 700, t, 0.25);

    // alarme
    const crit = st.alerts?.some((a) => a.level === 'crit');
    this._alarmTimer += dt;
    if (crit) {
      const beep = (this._alarmTimer % 0.9) < 0.32 ? 0.10 : 0.0;
      n.alarmGain.gain.setTargetAtTime(beep, t, 0.02);
      n.alarmOsc.frequency.setTargetAtTime(740, t, 0.05);
    } else {
      n.alarmGain.gain.setTargetAtTime(0, t, 0.08);
    }

    // radio: chiado leve, mais forte perto do buraco negro (interferencia ficticia
    // mas justificada como ruido sincrotron do disco captado pela antena)
    const radio = clamp((st.radioNoise ?? 0), 0, 1);
    n.radioGain.gain.setTargetAtTime(radio * 0.05, t, 0.3);
  }

  /** Bip curto de confirmacao da interface */
  blip(freq = 880, dur = 0.06) {
    if (!this.ready || !this.settings.get('audio.enabled')) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 * this.settings.get('audio.volume'), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.nodes.master ?? c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  suspend() { this.ctx?.suspend?.(); }
  resume() { this.ctx?.resume?.(); }
}
