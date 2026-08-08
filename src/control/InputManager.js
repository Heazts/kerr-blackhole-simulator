/**
 * InputManager — teclado, mouse (pointer lock) e roda.
 * Nao contem regra de jogo: apenas expoe o estado bruto.
 */

import { bus } from '../core/EventBus.js';

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = true;
    this._bind();
  }

  _bind() {
    const isTypingTarget = (t) =>
      t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');

    window.addEventListener('keydown', (e) => {
      if (isTypingTarget(e.target)) return;
      const k = e.code;
      if (!this.keys.has(k)) bus.emit('input:keydown', k, e);
      this.keys.add(k);
      // impede rolagem da pagina com as teclas de voo
      if ([
        'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab',
      ].includes(k)) e.preventDefault();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      bus.emit('input:keyup', e.code, e);
    });

    window.addEventListener('blur', () => this.keys.clear());

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 && !this.locked) this.requestLock();
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      bus.emit('input:lock', this.locked);
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      this.mouseDX += e.movementX || 0;
      this.mouseDY += e.movementY || 0;
    });

    window.addEventListener('wheel', (e) => {
      if (isTypingTarget(e.target)) return;
      if (e.target.closest && e.target.closest('.panel')) return;
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });

    window.addEventListener('contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
  }

  requestLock() {
    this.canvas.requestPointerLock?.();
  }
  exitLock() {
    if (this.locked) document.exitPointerLock?.();
  }

  down(code) { return this.keys.has(code); }
  /** eixo -1..1 a partir de duas teclas */
  axis(neg, pos) { return (this.down(pos) ? 1 : 0) - (this.down(neg) ? 1 : 0); }

  /** consome e zera os deltas acumulados */
  consumeMouse() {
    const d = { dx: this.mouseDX, dy: this.mouseDY, wheel: this.wheel };
    this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0;
    return d;
  }
}
