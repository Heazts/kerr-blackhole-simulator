/** Pontos balisticos do TDE [D]. Nao sofrem lente nem oclusao relativistica. */

import { Program } from './GLUtils.js';
import { Vec3 } from '../core/MathUtils.js';

const VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform vec3 uRight, uUp, uFwd;
uniform float uTanHalfFov, uAspect;
out float vFade;
void main(){
  float z = dot(aPos, uFwd);
  vec2 ndc = vec2(dot(aPos,uRight)/(max(z,1e-5)*uTanHalfFov*uAspect),
                  dot(aPos,uUp)/(max(z,1e-5)*uTanHalfFov));
  if(z <= 0.0) ndc = vec2(3.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = clamp(11.0/sqrt(max(z,1.0)), 1.2, 5.0);
  vFade = smoothstep(500.0, 2.0, z);
}`;

const FS = `#version 300 es
precision highp float;
in float vFade;
out vec4 fragColor;
void main(){
  vec2 p = gl_PointCoord*2.0-1.0;
  float a = smoothstep(1.0, 0.12, dot(p,p));
  fragColor = vec4(vec3(1.0,0.32,0.055)*(1.2+a*3.0)*vFade*a, a);
}`;

export class TransientRenderSystem {
  constructor(gl) {
    this.gl = gl;
    this.program = new Program(gl, VS, FS, 'tde-particles');
    this.vao = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.data = new Float32Array(0);
  }

  render(state, target) {
    const cloud = state.transients?.cloud;
    if (!cloud?.active || state.transients.mode !== 'tde') return false;
    const { camera, blackHole: bh } = state;
    if (this.data.length !== cloud.visible.length) this.data = new Float32Array(cloud.visible.length);
    const relBh = Vec3.sub(bh.position, camera.position).mul(1 / bh.rg);
    for (let i = 0; i < cloud.count; i++) {
      const k = i * 3;
      const p = new Vec3(cloud.visible[k], cloud.visible[k + 1], cloud.visible[k + 2])
        .applyQuat(bh.orientation).add(relBh);
      this.data[k] = p.x; this.data[k + 1] = p.y; this.data[k + 2] = p.z;
    }

    const gl = this.gl;
    target.bind();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    const b = camera.basis();
    this.program.use().vec3('uRight', b.right).vec3('uUp', b.up).vec3('uFwd', b.forward)
      .f('uTanHalfFov', camera.tanHalfFov).f('uAspect', target.width / target.height);
    gl.drawArrays(gl.POINTS, 0, cloud.count);
    gl.bindVertexArray(null); gl.disable(gl.BLEND);
    target.generateMipmap();
    target.setMinFilter(gl.LINEAR_MIPMAP_LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  dispose() {
    this.program.dispose();
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteVertexArray(this.vao);
  }
}
