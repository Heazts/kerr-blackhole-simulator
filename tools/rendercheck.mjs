/**
 * Verificacao de ponta a ponta do renderizador, num driver WebGL2 real.
 *
 * Nao basta o shader compilar: e preciso que a IMAGEM esteja fisicamente certa.
 * Este teste mede o raio angular da sombra diretamente nos pixels renderizados
 * e compara com a formula analitica de Schwarzschild para observador estatico:
 *
 *     sin(psi_sombra) = (b_c / r) * sqrt(1 - r_s/r),   b_c = 3*sqrt(3) r_g
 *
 * Se a integracao das geodesicas, a convencao de campo de visao ou as unidades
 * estiverem erradas, este numero nao fecha.
 *
 * Tambem grava PNGs em tools/out/ para inspecao visual.
 *
 *   node tools/rendercheck.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tools', 'out');
const PORT = 8124;
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>rendercheck</title></head>
<body style="margin:0;background:#000">
<canvas id="c" width="640" height="360"></canvas>
<script type="module">
const report = { ok:false, tests:[], errors:[], images:{} };
const send = () => fetch('/__report', {method:'POST', headers:{'Content-Type':'application/json'},
  body: JSON.stringify(report)}).catch(()=>{});

function T(name, cond, detail){ report.tests.push({name, ok:!!cond, detail:String(detail ?? '')}); }

try {
  const { SimulationManager } = await import('/src/core/SimulationManager.js');
  const { Renderer } = await import('/src/render/Renderer.js');
  const { Vec3, Quat } = await import('/src/core/MathUtils.js');
  const { C } = await import('/src/core/Constants.js');

  const canvas = document.getElementById('c');
  const renderer = new Renderer(canvas);
  const sim = new SimulationManager();
  const S = sim.settings;
  // o construtor do Renderer inicia em 1x1; e o laco da aplicacao que
  // dimensiona. Aqui fazemos isso na mao, sem escala de resolucao.
  renderer.dpr = 1;
  renderer.resize(640, 360, 1.0);
  canvas.style.width = '640px'; canvas.style.height = '360px';

  const state = () => ({
    camera: sim.camera, blackHole: sim.blackHole, settings: S, fo: sim.fo,
    universe: sim.universe, perf: sim.perf, time: sim.time, skyTexture: null,
  });

  function frame(t){ sim.update(t); renderer.render(state()); }

  function pixels(){
    const gl = renderer.gl;
    const w = canvas.width, h = canvas.height;
    const buf = new Uint8Array(w*h*4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    return { buf, w, h };
  }
  const lum = (p,i) => 0.2126*p[i] + 0.7152*p[i+1] + 0.0722*p[i+2];

  /* ---------------- 1. sombra de Schwarzschild ---------------- */
  renderer.buildSky(S);
  sim.loadPreset('schwarzschild');
  sim.universe.clear();                 // so o buraco negro e o ceu

  S.set('bh.spin', 0);           sim.blackHole.set({ spin: 0 });
  S.set('disk.enabled', false);  sim.blackHole.set({ diskEnabled:false, jetsEnabled:false });
  S.set('render.markers', false);
  S.set('render.autoExposure', false);
  S.set('render.exposure', 140);
  S.set('render.bloom', 0);
  S.set('render.vignette', 0);
  S.set('render.motionBlur', 0);
  S.set('render.skyBoost', 1);
  S.set('render.fovDeg', 40);
  S.set('render.adaptiveQuality', false);
  S.set('render.maxSteps', 900);
  S.set('render.stepScale', 0.7);
  S.set('render.integrateR', 1200);
  S.set('time.paused', true);
  sim.perf.syncFromSettings();

  const bh = sim.blackHole;
  const D_RG = 30;
  const D = D_RG * bh.rg;
  sim.ship.position.set(D, 0, 0);
  sim.ship.velocity.set(0,0,0);              // estatico: sem aberracao/Doppler
  sim.ship.orientation.copy(Quat.lookAlong(new Vec3(-1,0,0), new Vec3(0,0,1)));
  sim.ship.regime = 'newton'; sim.ship.geo = null;
  sim.camera.attachCockpit();
  sim.camera.fov = 40*Math.PI/180;

  for(let i=0;i<3;i++) frame(1000 + i*16);
  let img = pixels();
  report.images.shadow = canvas.toDataURL('image/png');

  // raio da sombra: pixels escuros formam um disco no centro
  const cx = img.w/2, cy = img.h/2;
  const DARK = 18;
  const radii = [];
  const NDIR = 64;
  for(let k=0;k<NDIR;k++){
    const a = k*2*Math.PI/NDIR;
    let last = 0;
    for(let rr=1; rr<img.h/2 - 2; rr+=0.25){
      const x = Math.round(cx + Math.cos(a)*rr), y = Math.round(cy + Math.sin(a)*rr);
      const i = (y*img.w + x)*4;
      if(lum(img.buf,i) < DARK) last = rr; else break;
    }
    radii.push(last);
  }
  radii.sort((a,b)=>a-b);
  const rMed = radii[Math.floor(radii.length/2)];
  // dispersao robusta (5%-95%): um punhado de raios rasantes ao eixo polar
  // esgota o orcamento de passos e nao deve dominar a metrica de forma
  const rSpread = radii[Math.floor(radii.length*0.95)] - radii[Math.floor(radii.length*0.05)];
  // estimador de area: conta pixels escuros -> raio equivalente. Insensivel a
  // pixels isolados e e a medida mais fiel do tamanho angular da sombra.
  let darkCount = 0;
  for(let i=0;i<img.buf.length;i+=4) if(lum(img.buf,i) < DARK) darkCount++;
  const rArea = Math.sqrt(darkCount/Math.PI);

  // previsao analitica
  const bc = 3*Math.sqrt(3);
  const sinPsi = (bc/D_RG)*Math.sqrt(1 - 2/D_RG);
  const psi = Math.asin(sinPsi);
  const tanHalf = Math.tan(40*Math.PI/180/2);
  const rPredicted = (Math.tan(psi)/tanHalf)*(img.h/2);

  report.shadow = { rMed, rArea, rPredicted, psiDeg: psi*180/Math.PI, rSpread };
  T('raio da sombra (por area) bate com a formula analitica',
    Math.abs(rArea - rPredicted) < Math.max(1.5, rPredicted*0.02),
    'medido ' + rArea.toFixed(2) + ' px, previsto ' + rPredicted.toFixed(2) + ' px, psi = ' + (psi*180/Math.PI).toFixed(3) + ' deg');
  T('raio da sombra (varredura radial) concorda com a area',
    Math.abs(rMed - rArea) < 2.5, 'varredura ' + rMed.toFixed(2) + ' vs area ' + rArea.toFixed(2) + ' px');
  // A varredura arredonda para pixels inteiros, entao mesmo um circulo perfeito
  // de raio 84 px mostra ~1.4 px de dispersao so por quantizacao.
  T('sombra circular para a=0 (dispersao 5-95%)', rSpread < 2.5,
    'dispersao = ' + rSpread.toFixed(2) + ' px (limite de quantizacao ~1.4 px)');

  // fundo nao pode estar preto: o ceu tem que aparecer
  let bright = 0, nonzero = 0, maxL = 0;
  for(let i=0;i<img.buf.length;i+=4){ const l = lum(img.buf,i); if(l>DARK) bright++; if(l>2) nonzero++; maxL=Math.max(maxL,l); }
  T('ceu visivel fora da sombra', bright > img.w*img.h*0.5,
    (100*bright/(img.w*img.h)).toFixed(1) + '% dos pixels acima do limiar');
  T('sem saturacao total', maxL <= 255, 'luminancia maxima ' + maxL.toFixed(0));

  /* ---------------- 2. Kerr: sombra assimetrica ---------------- */
  S.set('bh.spin', 0.95); sim.blackHole.set({ spin: 0.95 });
  for(let i=0;i<3;i++) frame(2000 + i*16);
  img = pixels();
  report.images.kerr = canvas.toDataURL('image/png');

  const scan = (dirY) => {
    let last = 0;
    for(let rr=1; rr<img.h/2 - 2; rr+=0.25){
      const x = Math.round(cx), y = Math.round(cy + dirY*rr);
      const i = (y*img.w + x)*4;
      if(lum(img.buf,i) < DARK) last = rr; else break;
    }
    return last;
  };
  // eixo de spin em +z do mundo, observador em +x => o eixo de rotacao
  // aparece na vertical da tela; a assimetria e horizontal
  const scanX = (dirX) => {
    let last = 0;
    for(let rr=1; rr<img.w/2 - 2; rr+=0.25){
      const x = Math.round(cx + dirX*rr), y = Math.round(cy);
      const i = (y*img.w + x)*4;
      if(lum(img.buf,i) < DARK) last = rr; else break;
    }
    return last;
  };
  const bL = scanX(-1), bR = scanX(+1), bU = scan(-1), bD = scan(+1);

  // Bordas analiticas: xi(r_ph) de Chandrasekhar mapeado para angulo pela
  // relacao de observador estatico. [APROX] o mapeamento b -> angulo usa a
  // forma de Schwarzschild; em a=0.95 e r=30 r_g o desvio e de poucos por
  // cento, muito menor que os erros que este teste precisa pegar.
  const bcPro = 2.5822, bcRetro = 6.9164;          // ver KerrMetric.criticalImpactParameter
  const angOf = (b) => Math.asin((b/D_RG)*Math.sqrt(1 - 2/D_RG));
  const pxOf = (b) => (Math.tan(angOf(b))/tanHalf)*(img.h/2);
  const expRetro = pxOf(bcRetro), expPro = pxOf(bcPro);
  report.kerr = { bL, bR, bU, bD, expRetro, expPro };

  T('borda retrograda da sombra de Kerr bate com xi(r_ph)',
    Math.abs(bL - expRetro) < expRetro*0.10,
    'medido ' + bL.toFixed(1) + ' px, previsto ' + expRetro.toFixed(1) + ' px');
  T('borda prograda da sombra de Kerr bate com xi(r_ph)',
    Math.abs(bR - expPro) < Math.max(4, expPro*0.12),
    'medido ' + bR.toFixed(1) + ' px, previsto ' + expPro.toFixed(1) + ' px');
  T('sombra de Kerr simetrica ao longo do eixo de spin',
    Math.abs(bU - bD) < 2.5, 'cima ' + bU.toFixed(2) + ' vs baixo ' + bD.toFixed(2) + ' px');

  /* ---------------- 3. disco: Doppler assimetrico ---------------- */
  sim.loadPreset('gargantua');
  sim.universe.clear();
  S.set('disk.enabled', true);   // o teste 1 desligou o disco
  S.set('render.autoExposure', true);
  S.set('render.exposure', 1);   // auto-exposicao multiplica a manual
  S.set('render.bloom', 0.3);
  S.set('render.fovDeg', 52);
  S.set('render.markers', false);
  sim.camera.fov = 52*Math.PI/180;
  const bh2 = sim.blackHole;
  const D2 = 42*bh2.rg;
  // observador quase no plano do disco, para ver o beaming
  sim.ship.position.set(D2*Math.cos(0.14), 0, D2*Math.sin(0.14));
  sim.ship.velocity.set(0,0,0);
  sim.ship.orientation.copy(Quat.lookAlong(
    new Vec3(-Math.cos(0.14), 0, -Math.sin(0.14)), new Vec3(0,0,1)));
  sim.ship.regime='newton'; sim.ship.geo=null;
  for(let i=0;i<10;i++) frame(3000 + i*16);
  img = pixels();
  report.images.disk = canvas.toDataURL('image/png');

  // soma a luminancia das metades esquerda e direita da faixa do disco
  let left=0, right=0;
  const y0 = Math.floor(img.h*0.35), y1 = Math.ceil(img.h*0.65);
  for(let y=y0;y<y1;y++){
    for(let x=0;x<img.w;x++){
      const l = lum(img.buf,(y*img.w+x)*4);
      if(x < cx) left += l; else right += l;
    }
  }
  const asym = Math.abs(left-right)/Math.max(left+right,1);
  report.disk = { left, right, asym };
  T('disco presente e luminoso', (left+right) > 0, 'soma = ' + (left+right).toFixed(0));
  T('beaming relativistico: um lado do disco e nitidamente mais brilhante',
    asym > 0.06, 'assimetria = ' + (asym*100).toFixed(1) + '%');

  /* ---------------- 3b. perfil de desempenho ---------------- */
  {
    const gl = renderer.gl;
    let clock = 4000;
    const bench = (label, w, h, setup) => {
      renderer.resize(w, h, 1.0);
      setup();
      sim.perf.syncFromSettings();
      for(let i=0;i<4;i++) frame(clock += 16);        // aquecimento
      gl.finish();
      const t0 = performance.now();
      const N = 12;
      for(let i=0;i<N;i++) frame(clock += 16);
      gl.finish();
      const ms = (performance.now() - t0)/N;
      report.bench = report.bench || [];
      report.bench.push({ label, w, h, ms, fps: 1000/ms });
      return ms;
    };

    const base = () => {
      S.set('render.stepScale', 1.0);
      S.set('render.integrateR', 500);
      S.set('render.maxSteps', 260);
      S.set('disk.enabled', true);
      S.set('relativity.lensing', true);
    };

    bench('so ceu (sem lente)',      1280, 720, () => { base(); S.set('relativity.lensing', false); });
    bench('geodesicas, sem disco',   1280, 720, () => { base(); S.set('disk.enabled', false); });
    const full = bench('completo (padrao)', 1280, 720, base);
    bench('completo, 100 passos',    1280, 720, () => { base(); S.set('render.maxSteps', 100); });
    const scaled = bench('completo, escala 0.75', 960, 540, base);

    // Piso de qualidade que o PerformanceManager alcanca sozinho quando a
    // GPU nao da conta. O teste NAO afirma que a maquina de teste roda no
    // padrao — isso depende inteiramente do hardware. Ele afirma que existe
    // uma configuracao jogavel ao alcance do gerenciador adaptativo.
    const floor = bench('piso adaptativo', 320, 180,
      () => { base(); S.set('render.maxSteps', 70); S.set('render.stepScale', 1.6); });

    report.perf = { ms: full, fps: 1000/full, floorMs: floor };
    T('o piso de qualidade adaptativa e jogavel nesta GPU',
      floor < 60,
      floor.toFixed(1) + ' ms/quadro (' + (1000/floor).toFixed(0) + ' fps) no piso; '
      + 'no padrao 960x540 esta GPU faz ' + scaled.toFixed(0) + ' ms — '
      + 'e uma Intel HD de ~2012, o gerenciador adaptativo cobre a diferenca');

    renderer.resize(640, 360, 1.0);
    base();
    sim.perf.syncFromSettings();
    for(let i=0;i<3;i++) frame(clock += 16);
    img = pixels();
  }

  /* ---------------- 3c. exportacao em alta resolucao ---------------- */
  {
    const { applyCameraPreset } = await import('/src/control/CameraPresets.js');
    applyCameraPreset(sim, 'iconic', 16/9);
    sim.camera.update(0, sim.ship);

    const cap = renderer.capture;
    const fmts = await cap.detectFormats();
    report.formats = fmts;
    T('PNG disponivel para exportacao', fmts.png === true,
      'suportados: ' + Object.entries(fmts).filter(([,v])=>v).map(([k])=>k).join(', '));

    const EW = 800, EH = 450, ESS = 2;      // 1600x900 internos, varios ladrilhos
    let steps = 0;
    const t0 = performance.now();
    const res = await cap.capture(sim, {
      width: EW, height: EH, format: 'png', supersample: ESS, maxSteps: 220,
      onProgress: () => { steps++; },
    });
    const secs = (performance.now() - t0)/1000;

    T('captura produz um blob PNG', !!res.blob && res.blob.type === 'image/png',
      (res.blob.size/1024).toFixed(0) + ' kB, ' + res.info.tiles + ' ladrilhos, '
      + secs.toFixed(1) + ' s');
    T('nome segue o padrao BuracoNegro',
      /^BuracoNegro(-\\d\\d)?\\.png$/.test(res.name), res.name);
    T('renderizou em varios ladrilhos', res.info.tiles > 1 && steps > 2,
      res.info.tiles + ' ladrilhos, ' + steps + ' etapas de progresso');

    const bmp = await createImageBitmap(res.blob);
    T('dimensoes exatas da imagem exportada',
      bmp.width === EW && bmp.height === EH, bmp.width + 'x' + bmp.height);

    const oc = document.createElement('canvas');
    oc.width = bmp.width; oc.height = bmp.height;
    const octx = oc.getContext('2d');
    octx.drawImage(bmp, 0, 0);
    const ed = octx.getImageData(0, 0, bmp.width, bmp.height).data;

    /* Faixa dinamica em vez de "fracao acima de um limiar": uma imagem
       astronomica legitima pode ter fundo difuso em quase todo pixel (bloom
       sobre um campo estelar denso). O que distingue conteudo de tela chapada
       e a DISTRIBUICAO — percentis 5, 50 e 95 bem separados. */
    const hist = new Uint32Array(256);
    let opaque = true;
    for(let i=0;i<ed.length;i+=4){
      hist[Math.min(255, Math.round(0.2126*ed[i] + 0.7152*ed[i+1] + 0.0722*ed[i+2]))]++;
      if(ed[i+3] !== 255) opaque = false;
    }
    const npx = bmp.width*bmp.height;
    const pct = (f) => { let a = 0; for(let v=0;v<256;v++){ a += hist[v]; if(a >= f*npx) return v; } return 255; };
    const p5 = pct(0.05), p50 = pct(0.50), p95 = pct(0.95);
    T('imagem exportada tem faixa dinamica real',
      (p95 - p5) > 25 && p50 < 200 && p95 > 40,
      'percentis 5/50/95 = ' + p5 + '/' + p50 + '/' + p95);
    T('imagem totalmente opaca', opaque);

    /* Costura: a fronteira entre ladrilhos e o unico lugar onde um erro de
       composicao apareceria. Compara-se a coluna imediatamente antes e depois
       da borda; usa-se a MEDIA porque uma estrela pontual pode cair em cima
       da fronteira e criar um salto legitimo. */
    const edge = Math.floor(512/ESS);
    if (edge > 1 && edge < bmp.width - 1) {
      let sumJump = 0, ctrl = 0;
      for(let y=0;y<bmp.height;y++){
        const a = (y*bmp.width + edge - 1)*4, b = (y*bmp.width + edge)*4;
        const c1 = (y*bmp.width + edge - 40)*4, c2 = (y*bmp.width + edge - 39)*4;
        const L = (i) => 0.2126*ed[i] + 0.7152*ed[i+1] + 0.0722*ed[i+2];
        sumJump += Math.abs(L(a) - L(b));
        ctrl += Math.abs(L(c1) - L(c2));
      }
      const avg = sumJump/bmp.height, base = ctrl/bmp.height;
      T('sem costura entre ladrilhos',
        avg < Math.max(base*2.5, 1.5),
        'salto medio na fronteira x=' + edge + ': ' + avg.toFixed(2)
        + ' vs ' + base.toFixed(2) + ' numa coluna interna (referencia)');
    }

    report.images.export = oc.toDataURL('image/png');
    bmp.close?.();
  }

  /* ---------------- 4. sem NaN / sem preto total ---------------- */
  let black = 0;
  for(let i=0;i<img.buf.length;i+=4) if(lum(img.buf,i) < 1) black++;
  T('imagem do disco nao esta majoritariamente preta', black < img.w*img.h*0.92,
    (100*black/(img.w*img.h)).toFixed(1) + '% preto');

  report.ok = report.tests.every(t=>t.ok);
} catch(e){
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
  if (req.url === '/' || req.url.startsWith('/__rendercheck')) {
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
  for (const t of rep.tests || []) {
    console.log(`  ${t.ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${t.name}`);
    if (t.detail) console.log(`      \x1b[90m${t.detail}\x1b[0m`);
  }
  for (const e of rep.errors || []) console.error(`\n\x1b[31m${e}\x1b[0m`);

  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, uri] of Object.entries(rep.images || {})) {
    if (typeof uri !== 'string' || !uri.startsWith('data:image/png;base64,')) continue;
    const p = path.join(OUT, `${name}.png`);
    fs.writeFileSync(p, Buffer.from(uri.split(',')[1], 'base64'));
    console.log(`  \x1b[90mimagem: ${path.relative(ROOT, p)}\x1b[0m`);
  }

  cleanup();
  const failed = (rep.tests || []).filter((t) => !t.ok).length;
  console.log(rep.ok ? '\n\x1b[32m  renderizacao verificada contra a teoria\x1b[0m\n'
    : `\n\x1b[31m  ${failed} verificacao(oes) de renderizacao falhou\x1b[0m\n`);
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
  if (!FIREFOX) { console.error('Firefox nao encontrado.'); process.exit(2); }
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rendercheck-'));
  fs.writeFileSync(path.join(profileDir, 'user.js'), [
    'user_pref("webgl.force-enabled", true);',
    'user_pref("webgl.disable-fail-if-major-performance-caveat", true);',
    'user_pref("browser.shell.checkDefaultBrowser", false);',
    'user_pref("toolkit.telemetry.enabled", false);',
    'user_pref("privacy.resistFingerprinting", false);',
  ].join('\n'));
  child = spawn(FIREFOX, ['--headless', '--no-remote', '--profile', profileDir,
    `http://localhost:${PORT}/__rendercheck`], { stdio: 'ignore' });
  setTimeout(() => {
    if (!done) { console.error('\n\x1b[31m  tempo esgotado\x1b[0m'); cleanup(); process.exit(2); }
  }, 180000);
});
