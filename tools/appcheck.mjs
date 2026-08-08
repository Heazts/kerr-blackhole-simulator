/**
 * Teste de fumaca da APLICACAO INTEIRA.
 *
 * Os outros testes exercitam fisica e renderizacao isoladamente. Este abre o
 * index.html de verdade num navegador headless, deixa a aplicacao bootar,
 * simula algumas interacoes e reporta qualquer erro de console, promessa
 * rejeitada ou campo de interface que ficou por preencher.
 *
 * Pega a classe de bug que os testes de unidade nao pegam: fiacao de eventos,
 * ids de DOM errados, ordem de inicializacao.
 *
 *   node tools/appcheck.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tools', 'out');
const PORT = 8125;
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

/** Script injetado antes do modulo principal: captura tudo que der errado. */
const PROBE = `<script>
window.__probe = { errors: [], warns: [] };
window.addEventListener('error', (e) => {
  window.__probe.errors.push(String(e.message) + ' @ ' + (e.filename||'?') + ':' + (e.lineno||0));
});
window.addEventListener('unhandledrejection', (e) => {
  window.__probe.errors.push('promessa rejeitada: ' + String(e.reason && e.reason.stack || e.reason));
});
const _err = console.error.bind(console);
console.error = (...a) => { window.__probe.errors.push(a.map(String).join(' ')); _err(...a); };
const _warn = console.warn.bind(console);
console.warn = (...a) => { window.__probe.warns.push(a.map(String).join(' ')); _warn(...a); };

function txt(id){ const e = document.getElementById(id); return e ? e.textContent.trim() : null; }

async function run(){
  const report = { ok:false, errors:[], warns:[], checks:[], hud:{} };
  const T = (name, cond, detail) => report.checks.push({name, ok:!!cond, detail:String(detail??'')});
  try {
    // espera o boot terminar (ou falhar)
    const t0 = Date.now();
    while(Date.now() - t0 < 90000){
      const boot = document.getElementById('boot');
      if(!boot || boot.classList.contains('done')) break;
      const be = txt('boot-err');
      if(be){ report.errors.push('erro de boot: ' + be); break; }
      await new Promise(r => setTimeout(r, 200));
    }
    const boot = document.getElementById('boot');
    T('boot concluiu', !boot || boot.classList.contains('done'),
      boot ? ('mensagem: ' + txt('boot-msg')) : 'tela de boot removida');
    const app = window.KERR;
    T('aplicacao exposta em window.KERR', !!app);
    if(!app) { report.errors.push('sem window.KERR'); throw new Error('sem app'); }

    // deixa alguns quadros rodarem
    await new Promise(r => setTimeout(r, 2500));
    // --- painel cientifico preenchido? ---
    const ids = ['k-mass','k-spin','k-rs','k-rplus','k-isco','k-shadow','k-dist',
                 'k-vel','k-dilat','k-tidal','k-spag','k-regime','k-eff','k-lum','k-tdisk'];
    const vazios = ids.filter(id => { const v = txt(id); return !v || v === '—'; });
    ids.forEach(id => { report.hud[id] = txt(id); });
    T('painel cientifico preenchido', vazios.length === 0,
      vazios.length ? ('sem valor: ' + vazios.join(', ')) : (ids.length + ' campos'));

    // --- controles gerados a partir do esquema ---
    const sliders = document.querySelectorAll('#ctrl input[type=range]').length;
    const checks  = document.querySelectorAll('#ctrl input[type=checkbox]').length;
    const bhP   = document.querySelectorAll('#preset-list .preset').length;
    const camP  = document.querySelectorAll('#cam-presets .preset').length;
    const wallP = document.querySelectorAll('#wall-presets .preset').length;
    T('controles gerados',
      sliders > 25 && checks > 10 && bhP === 8 && camP === 6 && wallP === 5,
      sliders + ' sliders, ' + checks + ' caixas, ' + bhP + ' buracos negros, '
      + camP + ' enquadramentos, ' + wallP + ' papeis de parede');
    T('aba de exportacao montada',
      document.querySelectorAll('#t-export input[type=range]').length >= 4
      && !!document.getElementById('btn-capture'),
      document.querySelectorAll('#t-export input').length + ' campos de exportacao');
    T('todo controle tem rotulo de fidelidade',
      document.querySelectorAll('#ctrl .tag').length >= sliders + checks,
      document.querySelectorAll('#ctrl .tag').length + ' rotulos');

    // --- interacoes ---
    const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', {code, bubbles:true}));

    key('KeyC');
    await new Promise(r => setTimeout(r, 400));
    const cmpRows = document.querySelectorAll('#compare-table tbody tr').length;
    T('modo comparacao monta a tabela', cmpRows === 8, cmpRows + ' linhas');
    key('KeyC');

    key('KeyK');
    // espera o HUD publicar um valor: numa GPU lenta um quadro pode levar
    // mais de um segundo, e um atraso fixo nao serve
    for(let i=0;i<40 && txt('clk-far') === '0.000 s';i++){
      await new Promise(r => setTimeout(r, 250));
    }
    T('relogios comparativos aparecem',
      !document.getElementById('clocks').classList.contains('hidden')
      && txt('clk-far') !== '0.000 s',
      'tau = ' + txt('clk-local') + ' | t = ' + txt('clk-far'));

    key('KeyL'); key('KeyM');
    await new Promise(r => setTimeout(r, 600));
    T('trajetoria prevista calculada',
      !!(app.sim.trajectory && app.sim.trajectory.points.length > 30),
      (app.sim.trajectory ? app.sim.trajectory.points.length/3 : 0) + ' pontos, status '
        + (app.sim.trajectory ? app.sim.trajectory.status : '-'));

    // troca de preset
    const before = app.sim.blackHole.mass;
    document.querySelectorAll('.preset')[2].click();
    await new Promise(r => setTimeout(r, 1200));
    T('troca de preset funciona', app.sim.blackHole.mass !== before,
      app.sim.blackHole.name + ', r_s = ' + (app.sim.blackHole.rs/1000).toFixed(1) + ' km');

    // perfil cinematografico
    document.getElementById('btn-cinematic').click();
    T('perfil cinematografico aplicado', app.sim.settings.profile === 'cinematic',
      'bloom = ' + app.sim.settings.get('render.bloom'));
    // o rodape e escrito pelo HUD, que atualiza a 15 Hz; numa GPU lenta um
    // quadro pode levar mais de um segundo, entao espera-se a condicao
    for(let i=0;i<40 && !(txt('fidelity-text')||'').includes('CINEMATIC');i++){
      await new Promise(r => setTimeout(r, 250));
    }
    T('rodape declara o modo cinematografico',
      (txt('fidelity-text')||'').includes('CINEMATIC'), txt('fidelity-text'));
    document.getElementById('btn-realistic').click();
    await new Promise(r => setTimeout(r, 1200));

    // modos de voo
    key('Digit1'); await new Promise(r => setTimeout(r, 300));
    T('modo livre', app.sim.mode === 'free', app.sim.mode);
    key('Digit3'); await new Promise(r => setTimeout(r, 500));
    T('modo cientifico usa camera em orbita',
      app.sim.mode === 'science' && app.sim.camera.mount === 'orbit', app.sim.camera.mount);
    key('Digit2'); await new Promise(r => setTimeout(r, 300));

    // empuxo move a nave
    const p0 = app.sim.ship.position.clone();
    const f0 = app.sim.time.frame;
    app.sim.ship.throttle = 1;
    app.sim.ship.setThrust(0, 0, 1);
    // espera QUADROS, nao tempo: numa GPU lenta 1,2 s pode nao conter
    // nenhum quadro, e o teste mediria deslocamento zero sem haver bug
    for(let i=0;i<60 && app.sim.time.frame - f0 < 4;i++){
      await new Promise(r => setTimeout(r, 200));
    }
    app.sim.ship.throttle = 0; app.sim.ship.setThrust(0,0,0);
    T('empuxo move a nave', p0.distanceTo(app.sim.ship.position) > 0,
      'deslocou ' + (p0.distanceTo(app.sim.ship.position)/1000).toFixed(1) + ' km em '
      + (app.sim.time.frame - f0) + ' quadros');

    // salvar / carregar
    T('salvar sessao', app.sim.save.saveLocal() === true);
    T('carregar sessao', app.sim.save.loadLocal() === true);
    /* Captura: com preserveDrawingBuffer=false o buffer ja foi apresentado e
       limpo quando o codigo assincrono roda. E preciso renderizar e ler na
       MESMA tarefa — por isso a chamada manual ao renderer aqui. */
    /* Estado DETERMINISTICO para a medicao: o perfil visual e a textura do
       ceu sao aplicados de forma sincrona aqui. Depender do laco para isso
       torna a medida refem da velocidade da GPU — numa maquina lenta o
       quadro medido pode sair antes da reconstrucao do ceu. */
    const cv = document.getElementById('gl');
    // enquadramento conhecido: sem isso mede-se o ceu para onde a nave
    // derivou, e o resultado varia com a velocidade da maquina
    const { applyCameraPreset } = await import('/src/control/CameraPresets.js');
    /* PAUSA antes de enquadrar. Num buraco negro de 10 massas solares o
       periodo orbital em 70 r_g e de 0,18 s: um unico passo de simulacao
       varre um quarto de orbita e a camera perde o alvo de vista. Isso e a
       fisica correta, nao um defeito — so nao da para medir enquadramento
       com a cena andando. */
    app.sim.settings.set('time.paused', true);
    applyCameraPreset(app.sim, 'iconic', cv.width/cv.height);
    app.sim.applyProfile('realistic');
    app.renderer.buildSky(app.sim.settings);
    app.renderer.post.resetAdaptation();
    app.sim.update(performance.now());
    app.renderer.render(app._state());        // prima a exposicao automatica
    app.sim.update(performance.now());
    app.renderer.render(app._state());
    report.shot = cv.toDataURL('image/png');

    const gl = app.renderer.gl;
    const buf = new Uint8Array(cv.width*cv.height*4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    /* Dois limiares diferentes, porque medem coisas diferentes:
       - "tem conteudo": qualquer pixel acima do preto absoluto;
       - "espaco escuro": pixels VISIVELMENTE claros. Luminancia 7/255 e preto
         para o olho — usar esse limiar reprovaria qualquer ceu realista, que
         tem um piso difuso de fundo em toda parte. */
    let any = 0, bright = 0, sum = 0;
    for(let i=0;i<buf.length;i+=4){
      const l = 0.2126*buf[i] + 0.7152*buf[i+1] + 0.0722*buf[i+2];
      sum += l;
      if(l > 3) any++;
      if(l > 45) bright++;
    }
    const npx = cv.width*cv.height;
    const pAny = 100*any/npx, pBright = 100*bright/npx;
    T('a cena renderiza conteudo (nao e um quadro preto)',
      pAny > 0.5 && pBright > 0.2,
      pAny.toFixed(1) + '% acima do preto, ' + pBright.toFixed(2) + '% claros, '
        + 'media ' + (sum/npx).toFixed(1) + ' em ' + cv.width + 'x' + cv.height);
    T('o espaco continua majoritariamente escuro', pBright < 45,
      pBright.toFixed(2) + '% dos pixels visivelmente claros (limiar 45/255)');
  } catch(e) {
    report.errors.push('excecao no teste: ' + String(e && e.stack || e));
  }
  report.errors = report.errors.concat(window.__probe.errors);
  report.warns = window.__probe.warns;
  report.ok = report.errors.length === 0 && report.checks.every(c => c.ok);
  fetch('/__report', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify(report) }).catch(()=>{});
}
window.addEventListener('load', () => setTimeout(run, 100));
</script>`;

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/__log') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.writeHead(200).end('ok');
      console.log(`  [90m· ${Buffer.concat(chunks).toString()}[0m`);
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/__report') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.writeHead(200).end('ok');
      finish(JSON.parse(Buffer.concat(chunks).toString() || '{}'));
    });
    return;
  }
  const rel = decodeURIComponent(req.url.split('?')[0]);
  if (rel === '/' || rel === '/index.html') {
    let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    html = html.replace('<script type="module"', `${PROBE}\n<script type="module"`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    return;
  }
  const f = path.join(ROOT, rel);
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
  for (const c of rep.checks || []) {
    console.log(`  ${c.ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${c.name}`);
    if (c.detail) console.log(`      \x1b[90m${c.detail}\x1b[0m`);
  }
  if (rep.hud && Object.keys(rep.hud).length) {
    console.log('\n  amostra do painel cientifico:');
    for (const [k, v] of Object.entries(rep.hud)) {
      console.log(`    ${k.padEnd(10)} ${v}`);
    }
  }
  for (const w of rep.warns || []) console.warn(`\n  \x1b[33maviso:\x1b[0m ${w}`);
  for (const e of rep.errors || []) console.error(`\n\x1b[31m  erro: ${e}\x1b[0m`);

  if (typeof rep.shot === 'string' && rep.shot.startsWith('data:image/png;base64,')) {
    fs.mkdirSync(OUT, { recursive: true });
    const p = path.join(OUT, 'app.png');
    fs.writeFileSync(p, Buffer.from(rep.shot.split(',')[1], 'base64'));
    console.log(`\n  \x1b[90mcaptura: ${path.relative(ROOT, p)}\x1b[0m`);
  }

  cleanup();
  console.log(rep.ok ? '\n\x1b[32m  aplicacao sobe e responde sem erros\x1b[0m\n'
    : '\n\x1b[31m  a aplicacao tem problemas\x1b[0m\n');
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
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appcheck-'));
  fs.writeFileSync(path.join(profileDir, 'user.js'), [
    'user_pref("webgl.force-enabled", true);',
    'user_pref("webgl.disable-fail-if-major-performance-caveat", true);',
    'user_pref("browser.shell.checkDefaultBrowser", false);',
    'user_pref("toolkit.telemetry.enabled", false);',
    'user_pref("dom.webaudio.enabled", true);',
  ].join('\n'));
  child = spawn(FIREFOX, ['--headless', '--no-remote', '--profile', profileDir,
    '--window-size=1280,720', `http://localhost:${PORT}/`], { stdio: 'ignore' });
  setTimeout(() => {
    if (!done) { console.error('\n\x1b[31m  tempo esgotado\x1b[0m'); cleanup(); process.exit(2); }
  }, 240000);
});
