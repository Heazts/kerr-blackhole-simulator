/**
 * Gera as imagens de vitrine do README, usando o proprio sistema de captura.
 *
 *   node tools/showcase.mjs
 *
 * Saem em docs/. Sao geradas pelo pipeline real de exportacao — nao ha
 * retoque, nem render offline diferente do que a aplicacao faz.
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const PORT = 8127;
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

const W = Number(process.argv[2] || 1600);
const H = Math.round(W * 9 / 16);

const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;background:#000"><canvas id="c" width="960" height="540"></canvas>
<script type="module">
const report = { images: {}, log: [], errors: [] };
const send = () => fetch('/__report', {method:'POST', headers:{'Content-Type':'application/json'},
  body: JSON.stringify(report)}).catch(()=>{});

try {
  const { SimulationManager } = await import('/src/core/SimulationManager.js');
  const { Renderer } = await import('/src/render/Renderer.js');
  const { applyCameraPreset } = await import('/src/control/CameraPresets.js');

  const canvas = document.getElementById('c');
  const renderer = new Renderer(canvas);
  const sim = new SimulationManager();
  renderer.resize(960, 540, 1.0);
  const S = sim.settings;
  S.set('time.paused', true);

  const shot = async (name, setup) => {
    setup();
    sim.update(performance.now());
    renderer.post.resetAdaptation();
    renderer.render({ camera:sim.camera, blackHole:sim.blackHole, settings:S, fo:sim.fo,
      universe:sim.universe, perf:sim.perf, time:sim.time, skyTexture:renderer.sky.texture });
    const res = await renderer.capture.capture(sim, { width:${W}, height:${H},
      format:'png', supersample:2, maxSteps:420, stepScale:0.8 });
    const buf = new Uint8Array(await res.blob.arrayBuffer());
    report.images[name] = btoa(String.fromCharCode(...buf.subarray(0, 0)));   // placeholder
    // envia como dataURL via FileReader (evita estourar a pilha do apply)
    report.images[name] = await new Promise((r) => {
      const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(res.blob);
    });
    report.log.push(name + ': ' + (res.blob.size/1024).toFixed(0) + ' kB, '
      + res.info.tiles + ' ladrilhos, ' + res.info.seconds.toFixed(1) + ' s');
  };

  // 1. Sagittarius A* — disco quente, vista quase de perfil
  await shot('01-sagittarius', () => {
    sim.loadPreset('sgrA');
    S.set('render.bloom', 0.45);
    applyCameraPreset(sim, 'iconic', ${W}/${H});
  });

  // 2. Kerr quase extremo — sombra achatada pelo arraste de referencial
  await shot('02-kerr-extremo', () => {
    sim.loadPreset('gargantua');
    S.set('render.bloom', 0.4);
    applyCameraPreset(sim, 'thirds', ${W}/${H});
  });

  // 3. M87* com jatos relativisticos
  await shot('03-m87-jatos', () => {
    sim.loadPreset('m87');
    sim.blackHole.set({ jetsEnabled: true, jetPower: 1.8, jetLength: 600 });
    S.set('render.bloom', 0.5);
    applyCameraPreset(sim, 'edgeOn', ${W}/${H});
  });

  // 4. Vista polar: disco inteiro e anel de fotons
  await shot('04-polar', () => {
    sim.loadPreset('smbh1e9');
    S.set('render.bloom', 0.4);
    applyCameraPreset(sim, 'polar', ${W}/${H});
  });

  // 5. Lente gravitacional pura: sem disco, so o ceu distorcido
  await shot('05-lente', () => {
    sim.loadPreset('schwarzschild');
    S.set('disk.enabled', false);
    sim.blackHole.set({ diskEnabled: false });
    S.set('render.bloom', 0.25);
    S.set('render.skyBoost', 2.2);
    applyCameraPreset(sim, 'grazing', ${W}/${H});
  });

  // 6. Modo educacional: falsa cor + marcadores
  await shot('06-educacional', () => {
    sim.loadPreset('stellar10');
    S.set('disk.enabled', true);
    sim.blackHole.set({ diskEnabled: true });
    S.set('render.colorMode', 1);
    S.set('render.markers', true);
    S.set('render.skyBoost', 1.0);
    S.set('render.bloom', 0.3);
    applyCameraPreset(sim, 'iconic', ${W}/${H});
  });
} catch(e) { report.errors.push(String(e && e.stack || e)); }
send();
</script></body></html>`;

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/__report') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => { res.writeHead(200).end('ok'); finish(JSON.parse(Buffer.concat(chunks).toString() || '{}')); });
    return;
  }
  if (req.url === '/' || req.url.startsWith('/__show')) {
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
  fs.mkdirSync(DOCS, { recursive: true });
  console.log('');
  for (const l of rep.log || []) console.log('  ' + l);
  for (const e of rep.errors || []) console.error(`\n\x1b[31m${e}\x1b[0m`);
  let n = 0;
  for (const [name, uri] of Object.entries(rep.images || {})) {
    if (typeof uri !== 'string' || !uri.startsWith('data:image/png;base64,')) continue;
    const p = path.join(DOCS, `${name}.png`);
    fs.writeFileSync(p, Buffer.from(uri.split(',')[1], 'base64'));
    console.log(`  \x1b[32m✓\x1b[0m ${path.relative(ROOT, p)}`);
    n++;
  }
  cleanup();
  console.log(`\n  ${n} imagens em docs/\n`);
  process.exit(n > 0 ? 0 : 1);
}

function cleanup() {
  try { child?.kill(); } catch {}
  try { server.close(); } catch {}
  try { if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
}

const FIREFOX = ['C:/Program Files/Mozilla Firefox/firefox.exe',
  'C:/Program Files (x86)/Mozilla Firefox/firefox.exe'].find((p) => fs.existsSync(p));

server.listen(PORT, () => {
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'showcase-'));
  fs.writeFileSync(path.join(profileDir, 'user.js'),
    'user_pref("webgl.force-enabled", true);\nuser_pref("webgl.disable-fail-if-major-performance-caveat", true);\n');
  child = spawn(FIREFOX, ['--headless', '--no-remote', '--profile', profileDir,
    `http://localhost:${PORT}/`], { stdio: 'ignore' });
  setTimeout(() => { if (!done) { console.error('tempo esgotado'); cleanup(); process.exit(2); } }, 900000);
});
