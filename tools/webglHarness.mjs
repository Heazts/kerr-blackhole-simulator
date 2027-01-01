/** Infraestrutura comum dos testes WebGL em navegador real. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const FIREFOX_CANDIDATES = [
  'C:/Program Files/Mozilla Firefox/firefox.exe',
  'C:/Program Files (x86)/Mozilla Firefox/firefox.exe',
];

export function firefoxPath() {
  return FIREFOX_CANDIDATES.find((p) => fs.existsSync(p)) ?? null;
}

export function launchWebGLFirefox({ prefix, url, prefs = [], args = [] }) {
  const exe = firefoxPath();
  if (!exe) return null;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  const basePrefs = [
    'user_pref("webgl.force-enabled", true);',
    'user_pref("webgl.disable-fail-if-major-performance-caveat", true);',
    'user_pref("webgl.disabled", false);',
    'user_pref("browser.shell.checkDefaultBrowser", false);',
    'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
    'user_pref("toolkit.telemetry.enabled", false);',
  ];
  fs.writeFileSync(path.join(profileDir, 'user.js'), [...basePrefs, ...prefs].join('\n'));
  const child = spawn(exe, ['--headless', '--no-remote', '--profile', profileDir, ...args, url],
    { stdio: 'ignore' });
  return { child, profileDir };
}

export function cleanupBrowserSession(session) {
  try { session?.child?.kill(); } catch {}
  try { if (session?.profileDir) fs.rmSync(session.profileDir, { recursive: true, force: true }); } catch {}
}

/** Resposta estatica com bloqueio de traversal compartilhada pelos harnesses. */
export function serveWorkspaceFile(req, res, root, mime = {}) {
  let urlPath;
  try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); }
  catch { res.writeHead(400).end('400'); return; }
  const base = path.resolve(root);
  const file = path.resolve(base, `.${urlPath.replaceAll('\\', '/')}`);
  const relative = path.relative(base, file);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    res.writeHead(relative ? 403 : 404).end(relative ? '403' : '404');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('404'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  });
}
