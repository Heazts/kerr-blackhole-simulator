/**
 * Compila TODOS os shaders num driver WebGL2 de verdade e reporta o resultado.
 *
 * Como: sobe um servidor local, abre uma pagina de teste no Firefox headless,
 * a pagina compila os programas e devolve o relatorio por POST.
 * Detecta erros que a checagem estatica nao pega (tipos, builtins inexistentes,
 * limites de uniforms, precisao).
 *
 *   node tools/glslcheck.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8123;

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };

const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>glslcheck</title></head>
<body><canvas id="c" width="64" height="64"></canvas>
<script type="module">
const report = { ok: false, gl: null, programs: [], errors: [], info: {} };

function send(){
  fetch('/__report', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify(report) }).catch(()=>{});
}

try {
  const { COMMON_GLSL } = await import('/src/render/shaders/common.glsl.js');
  const { SKY_SHARP_GLSL, SKY_BG_FS, SKY_STARS_VS, SKY_STARS_FS } = await import('/src/render/shaders/sky.glsl.js');
  const { KERR_GLSL } = await import('/src/render/shaders/kerr.glsl.js');
  const { BODIES_GLSL } = await import('/src/render/shaders/bodies.glsl.js');
  const { MAIN_FS } = await import('/src/render/shaders/main.glsl.js');
  const post = await import('/src/render/shaders/post.glsl.js');

  const canvas = document.getElementById('c');
  const gl = canvas.getContext('webgl2', { antialias:false, depth:false });
  if(!gl){ report.errors.push('sem contexto webgl2'); send(); throw new Error('no gl'); }
  report.gl = gl.getParameter(gl.VERSION);
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  report.info = {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?',
    colorFloat: !!gl.getExtension('EXT_color_buffer_float'),
    maxFragUniformVectors: gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS),
    maxVaryings: gl.getParameter(gl.MAX_VARYING_VECTORS),
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
  };

  function compile(type, src, label){
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
      const log = gl.getShaderInfoLog(s) || '';
      const lines = src.split('\\n');
      const nums = new Set();
      const re = /ERROR:\\s*\\d+:(\\d+)/g; let m;
      while((m = re.exec(log))) nums.add(parseInt(m[1],10));
      const ctx = [...nums].slice(0,12).map(n => n + ': ' + (lines[n-1]||''));
      report.errors.push({ label, log: log.slice(0, 4000), ctx });
      return null;
    }
    return s;
  }
  function link(vs, fs, label){
    const v = compile(gl.VERTEX_SHADER, vs, label+'.vs');
    const f = compile(gl.FRAGMENT_SHADER, fs, label+'.fs');
    if(!v || !f){ report.programs.push({ label, ok:false }); return; }
    const p = gl.createProgram();
    gl.attachShader(p,v); gl.attachShader(p,f); gl.linkProgram(p);
    const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
    if(!ok) report.errors.push({ label: label+'.link', log: gl.getProgramInfoLog(p) });
    // conta uniforms ativos: revela se algo foi otimizado fora sem querer
    const n = ok ? gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) : 0;
    report.programs.push({ label, ok, uniforms: n });
  }

  const inject = (s) => s.replace('__COMMON__', COMMON_GLSL);

  link(post.FS_QUAD_VS, inject(SKY_BG_FS), 'sky-bg');
  link(SKY_STARS_VS, inject(SKY_STARS_FS), 'sky-stars');
  link(post.FS_QUAD_VS, post.BLOOM_PREFILTER_FS, 'bloom-prefilter');
  link(post.FS_QUAD_VS, post.BLUR_FS, 'blur');
  link(post.FS_QUAD_VS, post.BLOOM_UP_FS, 'bloom-up');
  link(post.FS_QUAD_VS, post.ADAPT_FS, 'adapt');
  link(post.FS_QUAD_VS, post.COMPOSITE_FS, 'composite');

  const mainFs = MAIN_FS
    .replace('__COMMON__', COMMON_GLSL)
    .replace('__SKY_SHARP__', SKY_SHARP_GLSL)
    .replace('__KERR__', KERR_GLSL)
    .replace('__BODIES__', BODIES_GLSL);
  report.mainFsLines = mainFs.split('\\n').length;
  link(post.FS_QUAD_VS, mainFs, 'raytracer');

  report.ok = report.errors.length === 0;
} catch(e) {
  report.errors.push({ label:'excecao', log: String(e && e.stack || e) });
}
send();
</script></body></html>`;

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/__report') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.writeHead(200).end('ok');
      finish(JSON.parse(body || '{}'));
    });
    return;
  }
  if (req.url === '/' || req.url.startsWith('/__glslcheck')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
    return;
  }
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404).end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
});

let child = null;
let done = false;
let profileDir = null;

function finish(rep) {
  if (done) return;
  done = true;

  console.log('\n  driver:', rep.gl || '?', '|', rep.info?.renderer || '?');
  if (rep.info) {
    console.log('  EXT_color_buffer_float:', rep.info.colorFloat,
      '| max frag uniform vectors:', rep.info.maxFragUniformVectors,
      '| max texture:', rep.info.maxTexture);
  }
  if (rep.mainFsLines) console.log('  shader principal:', rep.mainFsLines, 'linhas\n');

  for (const p of rep.programs || []) {
    console.log(`  ${p.ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${p.label}` +
      (p.ok ? ` \x1b[90m(${p.uniforms} uniforms ativos)\x1b[0m` : ''));
  }
  for (const e of rep.errors || []) {
    console.error(`\n\x1b[31m✗ ${e.label || 'erro'}\x1b[0m`);
    console.error(e.log);
    if (e.ctx?.length) console.error('  contexto:\n    ' + e.ctx.join('\n    '));
  }

  cleanup();
  console.log(rep.ok ? '\n\x1b[32m  todos os shaders compilaram e ligaram\x1b[0m\n'
    : '\n\x1b[31m  falha na compilacao dos shaders\x1b[0m\n');
  process.exit(rep.ok ? 0 : 1);
}

function cleanup() {
  try { child?.kill(); } catch {}
  try { server.close(); } catch {}
  try { if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
}

const FIREFOX = [
  'C:/Program Files/Mozilla Firefox/firefox.exe',
  'C:/Program Files (x86)/Mozilla Firefox/firefox.exe',
].find((p) => fs.existsSync(p));

server.listen(PORT, () => {
  if (!FIREFOX) {
    console.error('Firefox nao encontrado; abra http://localhost:' + PORT + ' manualmente.');
    return;
  }
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'glslcheck-'));
  fs.writeFileSync(path.join(profileDir, 'user.js'), [
    'user_pref("webgl.force-enabled", true);',
    'user_pref("webgl.disable-fail-if-major-performance-caveat", true);',
    'user_pref("webgl.disabled", false);',
    'user_pref("gfx.webrender.software", true);',
    'user_pref("browser.shell.checkDefaultBrowser", false);',
    'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
    'user_pref("toolkit.telemetry.enabled", false);',
  ].join('\n'));

  child = spawn(FIREFOX, [
    '--headless', '--no-remote', '--profile', profileDir,
    `http://localhost:${PORT}/__glslcheck`,
  ], { stdio: 'ignore' });

  setTimeout(() => {
    if (!done) {
      console.error('\n\x1b[31m  tempo esgotado: o navegador nao devolveu o relatorio\x1b[0m');
      cleanup();
      process.exit(2);
    }
  }, 90000);
});
