/**
 * Algebra vetorial em precisao dupla (Number do JS = IEEE-754 binary64).
 * Toda a fisica roda aqui; so no ultimo instante convertemos para float32 da GPU,
 * e sempre em coordenadas relativas a camera (ver FloatingOriginSystem).
 */

export class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }

  static of(x, y, z) { return new Vec3(x, y, z); }
  static zero() { return new Vec3(0, 0, 0); }
  static fromArray(a) { return new Vec3(a[0], a[1], a[2]); }
  /** Direcao unitaria a partir de angulos esfericos (theta do +z, phi do +x) */
  static fromSpherical(theta, phi) {
    const s = Math.sin(theta);
    return new Vec3(s * Math.cos(phi), s * Math.sin(phi), Math.cos(theta));
  }

  clone() { return new Vec3(this.x, this.y, this.z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  toArray() { return [this.x, this.y, this.z]; }

  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  mul(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  addScaled(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  neg() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }

  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) {
    return new Vec3(
      this.y * v.z - this.z * v.y,
      this.z * v.x - this.x * v.z,
      this.x * v.y - this.y * v.x,
    );
  }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.hypot(this.x, this.y, this.z); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  distanceSqTo(v) {
    const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }
  normalize() {
    const l = this.length();
    if (l > 0) { this.x /= l; this.y /= l; this.z /= l; }
    return this;
  }
  normalized() { return this.clone().normalize(); }

  /** Componente paralela a n (n unitario) */
  projectOnto(n) { return n.clone().mul(this.dot(n)); }
  /** Componente perpendicular a n (n unitario) */
  rejectFrom(n) { return this.clone().sub(n.clone().mul(this.dot(n))); }

  applyQuat(q) {
    const { x, y, z } = this;
    const { x: qx, y: qy, z: qz, w: qw } = q;
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return this;
  }

  isFinite() { return Number.isFinite(this.x) && Number.isFinite(this.y) && Number.isFinite(this.z); }

  static add(a, b) { return new Vec3(a.x + b.x, a.y + b.y, a.z + b.z); }
  static sub(a, b) { return new Vec3(a.x - b.x, a.y - b.y, a.z - b.z); }
  static mul(a, s) { return new Vec3(a.x * s, a.y * s, a.z * s); }
  static cross(a, b) { return a.cross(b); }
  static dot(a, b) { return a.dot(b); }
  static lerp(a, b, t) {
    return new Vec3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
  }
}

/** Quaternion unitario para orientacao (evita gimbal lock; renormalizado a cada passo) */
export class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }

  static identity() { return new Quat(); }
  static fromAxisAngle(axis, ang) {
    const h = ang * 0.5, s = Math.sin(h);
    const a = axis.normalized();
    return new Quat(a.x * s, a.y * s, a.z * s, Math.cos(h));
  }
  /** Quaternion que leva o eixo +z ate `dir` (com `up` como referencia de rolagem) */
  static lookAlong(dir, up = new Vec3(0, 0, 1)) {
    const f = dir.normalized();
    let u = up.clone();
    if (Math.abs(f.dot(u)) > 0.9995) u = Math.abs(f.z) < 0.9 ? new Vec3(0, 0, 1) : new Vec3(1, 0, 0);
    const r = u.cross(f).normalize();
    const nu = f.cross(r).normalize();
    return Quat.fromBasis(r, nu, f);
  }
  /** Constroi a partir de uma base ortonormal destra (right, up, forward) */
  static fromBasis(r, u, f) {
    const m00 = r.x, m01 = u.x, m02 = f.x;
    const m10 = r.y, m11 = u.y, m12 = f.y;
    const m20 = r.z, m21 = u.z, m22 = f.z;
    const tr = m00 + m11 + m22;
    let q;
    if (tr > 0) {
      const s = 0.5 / Math.sqrt(tr + 1);
      q = new Quat((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
    } else if (m00 > m11 && m00 > m22) {
      const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
      q = new Quat(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
    } else if (m11 > m22) {
      const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
      q = new Quat((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
    } else {
      const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
      q = new Quat((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
    }
    return q.normalize();
  }

  clone() { return new Quat(this.x, this.y, this.z, this.w); }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }

  /** this = this * q  (rotacao local: q aplicado no referencial ja rotacionado) */
  mul(q) {
    const { x: ax, y: ay, z: az, w: aw } = this;
    const { x: bx, y: by, z: bz, w: bw } = q;
    this.x = aw * bx + ax * bw + ay * bz - az * by;
    this.y = aw * by - ax * bz + ay * bw + az * bx;
    this.z = aw * bz + ax * by - ay * bx + az * bw;
    this.w = aw * bw - ax * bx - ay * by - az * bz;
    return this;
  }
  /** this = q * this  (rotacao no referencial global) */
  premul(q) {
    const t = q.clone().mul(this);
    return this.copy(t);
  }
  conjugate() { return new Quat(-this.x, -this.y, -this.z, this.w); }
  normalize() {
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l;
    return this;
  }
  right()   { return new Vec3(1, 0, 0).applyQuat(this); }
  up()      { return new Vec3(0, 1, 0).applyQuat(this); }
  forward() { return new Vec3(0, 0, 1).applyQuat(this); }

  static slerp(a, b, t) {
    let cos = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
    let bb = b;
    if (cos < 0) { bb = new Quat(-b.x, -b.y, -b.z, -b.w); cos = -cos; }
    if (cos > 0.9995) {
      return new Quat(
        a.x + (bb.x - a.x) * t, a.y + (bb.y - a.y) * t,
        a.z + (bb.z - a.z) * t, a.w + (bb.w - a.w) * t,
      ).normalize();
    }
    const th = Math.acos(cos), s = Math.sin(th);
    const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return new Quat(
      a.x * wa + bb.x * wb, a.y * wa + bb.y * wb,
      a.z * wa + bb.z * wb, a.w * wa + bb.w * wb,
    ).normalize();
  }
}

/** Matriz 3x3 column-major (compativel com mat3 do GLSL) */
export function mat3FromBasis(ex, ey, ez) {
  return new Float32Array([ex.x, ex.y, ex.z, ey.x, ey.y, ey.z, ez.x, ez.y, ez.z]);
}

/** Transposta de uma mat3 column-major */
export function mat3Transpose(m) {
  return new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const deg = (r) => (r * 180) / Math.PI;
export const rad = (d) => (d * Math.PI) / 180;

/** Gerador pseudoaleatorio deterministico (mulberry32) — universo reprodutivel */
export function makeRNG(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Amostra gaussiana (Box-Muller) a partir de um rng uniforme */
export function gaussian(rng, mean = 0, sigma = 1) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return mean + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
