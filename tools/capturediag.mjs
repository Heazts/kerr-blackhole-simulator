/**
 * Diagnostico do caminho de exportacao.
 *
 * Renderiza a MESMA cena de dois jeitos — quadro inteiro na tela e captura em
 * ladrilhos — e compara os histogramas. Se o caminho de exportacao tiver bug,
 * as duas imagens divergem.
 *
 *   node tools/capturediag.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tools', 'out');
const PORT = 8126;
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;background:#000"><canvas id="c" width="960" height="540"></canvas>
<script type="module">
const report = { cases: [], images: {}, errors: [] };
const send = () => fetch('/__report', {method:'POST', headers:{'Content-Type':'application/json'},
  body: JSON.stringify(report)}).catch(()=>{});

function stats(data, w, h){
  const hist = new Uint32Array(256);
  let sum = 0;
  for(let i=0;i<data.length;i+=4){
    const l = Math.min(255, Math.round(0.2126*data[i] + 0.7152*data[i+1] + 0.0722*data[i+2]));
    hist[l]++; sum += l;
  }
  const n = w*h;
  const pct = (f) => { let a=0; for(let v=0;v<256;v++){ a+=hist[v]; if(a>=f*n) return v; } return 255; };
  return { mean:+(sum/n).toFixed(2), p1:pct(0.01), p50:pct(0.5), p95:pct(0.95), p999:pct(0.999),
           black:+(100*hist[0]/n).toFixed(2) };
}

try {
  const { SimulationManager } = await import('/src/core/SimulationManager.js');
  const { Renderer } = await import('/src/render/Renderer.js');
  const { applyCameraPreset } = await import('/src/control/CameraPresets.js');

  const canvas = document.getElementById('c');
  const renderer = new Renderer(canvas);
  const sim = new SimulationManager();
  renderer.dpr = 1;
  renderer.resize(960, 540, 1.0);
  renderer.buildSky(sim.settings);

  const state = () => ({
    camera: sim.camera, blackHole: sim.blackHole, settings: sim.settings, fo: sim.fo,
    universe: sim.universe, perf: sim.perf, time: sim.time, skyTexture: renderer.sky.texture,
  });

  const screenShot = (label) => {
    sim.update(performance.now());
    renderer.render(state());
    const gl = renderer.gl;
    const buf = new Uint8Array(canvas.width*canvas.height*4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    report.images[label] = canvas.toDataURL('image/png');
    return stats(buf, canvas.width, canvas.height);
  };

  const exportShot = async (label, w, h, ss, extra) => {
    const res = await renderer.capture.capture(sim, Object.assign({ width:w, height:h,
      format:'png', supersample:ss, maxSteps:220 }, extra || {}));
    const bmp = await createImageBitmap(res.blob);
    const oc = document.createElement('canvas');
    oc.width = bmp.width; oc.height = bmp.height;
    const ctx = oc.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0,0,bmp.width,bmp.height).data;
    report.images[label] = oc.toDataURL('image/png');
    const st = stats(d, bmp.width, bmp.height);
    st.tiles = res.info.tiles; st.name = res.name;
    bmp.close?.();
    return st;
  };

  sim.settings.set('time.paused', true);

  // --- CASO 1: estado inicial padrao (Sgr A*, observador a 220 r_g) ---
  sim.loadPreset('sgrA');
  sim.update(performance.now());
  renderer.post.resetAdaptation();
  renderer.render(state());                       // prima a exposicao
  report.cases.push({ caso:'padrao/tela', ...screenShot('a_tela_padrao'),
    rRg:+(sim.diagnostics.rRg||0).toFixed(1) });
  report.cases.push({ caso:'padrao/exportado', ...(await exportShot('b_export_padrao', 960, 540, 1)) });

  // --- CASO 2: mesmo estado, exportado em 4K com supersampling (como o usuario) ---
  report.cases.push({ caso:'padrao/4K ss2', ...(await exportShot('c_export_4k', 1920, 1080, 2)) });

  // --- CASO 3: com enquadramento de camera ---
  applyCameraPreset(sim, 'iconic', 16/9);
  sim.update(performance.now());
  renderer.post.resetAdaptation();
  renderer.render(state());
  report.cases.push({ caso:'iconico/tela', ...screenShot('d_tela_iconico'),
    rRg:+(sim.diagnostics.rRg||0).toFixed(1) });
  report.cases.push({ caso:'iconico/exportado', ...(await exportShot('e_export_iconico', 960, 540, 1)) });

  /* --- CASO 4: EXPOSICAO MANUAL nos dois caminhos ---
     Isola medicao de renderizacao: se as duas imagens baterem com exposicao
     fixa, o render esta correto e o bug esta na auto-exposicao. Se divergirem,
     o bug esta no render em ladrilhos. */
  sim.settings.set('render.autoExposure', false);
  sim.settings.set('render.exposure', 1.2);
  sim.settings.set('render.bloom', 0);          // tira o bloom da equacao
  sim.update(performance.now());
  renderer.render(state());
  report.cases.push({ caso:'manual/tela', ...screenShot('f_tela_manual') });
  report.cases.push({ caso:'manual/exportado', ...(await exportShot('g_export_manual', 960, 540, 1)) });

  // --- CASO 5: manual + passos identicos aos da tela ---
  report.cases.push({ caso:'manual/export passos iguais',
    ...(await exportShot('h_export_mesmospassos', 960, 540, 1, { maxSteps: 260, stepScale: 1.0 })) });
} catch(e) {
  report.errors.push(String(e && e.stack || e));
}
send();
</script></body></html>`;

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/__report') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => { res.writeHead(200).end('ok'); finish(JSON.parse(Buffer.concat(chunks).toString() || '{}')); });
    return;
  }
  if (req.url === '/' || req.url.startsWith('/__diag')) {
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

let child = null, done = false, profileDir = null;

function finish(rep) {
  if (done) return;
  done = true;
  console.log('');
  console.log('  caso                    media    p1   p50   p95  p99.9  %preto  extra');
  for (const c of rep.cases || []) {
    console.log('  ' + String(c.caso).padEnd(22)
      + String(c.mean).padStart(7) + String(c.p1).padStart(6) + String(c.p50).padStart(6)
      + String(c.p95).padStart(6) + String(c.p999).padStart(7) + String(c.black).padStart(8)
      + '  ' + (c.rRg ? ('r=' + c.rRg + ' r_g') : (c.tiles ? (c.tiles + ' ladrilhos') : '')));
  }
  for (const e of rep.errors || []) console.error(`\n\x1b[31m${e}\x1b[0m`);

  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, uri] of Object.entries(rep.images || {})) {
    if (typeof uri !== 'string' || !uri.startsWith('data:image/png;base64,')) continue;
    const p = path.join(OUT, `diag_${name}.png`);
    fs.writeFileSync(p, Buffer.from(uri.split(',')[1], 'base64'));
    console.log(`  \x1b[90m${path.relative(ROOT, p)}\x1b[0m`);
  }
  cleanup();
  process.exit(0);
}

function cleanup() {
  try { child?.kill(); } catch {}
  try { server.close(); } catch {}
  try { if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
}

const FIREFOX = ['C:/Program Files/Mozilla Firefox/firefox.exe',
  'C:/Program Files (x86)/Mozilla Firefox/firefox.exe'].find((p) => fs.existsSync(p));

server.listen(PORT, '127.0.0.1', () => {
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capdiag-'));
  fs.writeFileSync(path.join(profileDir, 'user.js'),
    'user_pref("webgl.force-enabled", true);\nuser_pref("webgl.disable-fail-if-major-performance-caveat", true);\n');
  child = spawn(FIREFOX, ['--headless', '--no-remote', '--profile', profileDir,
    `http://127.0.0.1:${PORT}/`], { stdio: 'ignore' });
  setTimeout(() => { if (!done) { console.error('tempo esgotado'); cleanup(); process.exit(2); } }, 280000);
});
