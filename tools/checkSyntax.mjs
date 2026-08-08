/**
 * Verificacao estatica leve:
 *   1. sintaxe de todos os modulos JS (node --check)
 *   2. balanceamento de chaves/parenteses nos blocos GLSL
 *   3. marcadores de injecao (__COMMON__ etc.) todos resolvidos
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (['node_modules', '.git'].includes(e.name)) continue;
      walk(p);
    } else if (/\.(mjs|js)$/.test(e.name)) files.push(p);
  }
}
walk(ROOT);

let fails = 0;

for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    fails++;
    console.error(`\x1b[31m✗ sintaxe\x1b[0m ${path.relative(ROOT, f)}`);
    console.error(String(e.stderr || e.message).split('\n').slice(0, 6).join('\n'));
  }
}

// --- GLSL ---
const glslFiles = files.filter((f) => f.includes('shaders'));
for (const f of glslFiles) {
  const src = fs.readFileSync(f, 'utf8');
  const blocks = [...src.matchAll(/\/\* glsl \*\/`([\s\S]*?)`;/g)].map((m) => m[1]);
  for (const [i, b] of blocks.entries()) {
    const counts = { '{': 0, '}': 0, '(': 0, ')': 0 };
    for (const ch of b) if (ch in counts) counts[ch]++;
    if (counts['{'] !== counts['}'] || counts['('] !== counts[')']) {
      fails++;
      console.error(`\x1b[31m✗ GLSL desbalanceado\x1b[0m ${path.relative(ROOT, f)} bloco ${i}`,
        counts);
    }
  }
}

// --- marcadores de injecao ---
const rt = fs.readFileSync(path.join(ROOT, 'src/render/RayTracingSystem.js'), 'utf8');
const mainFs = fs.readFileSync(path.join(ROOT, 'src/render/shaders/main.glsl.js'), 'utf8');
for (const marker of ['__COMMON__', '__SKY_SHARP__', '__KERR__', '__BODIES__']) {
  if (!mainFs.includes(marker)) {
    fails++;
    console.error(`\x1b[31m✗ marcador ausente no main.glsl.js:\x1b[0m ${marker}`);
  }
  if (!rt.includes(marker)) {
    fails++;
    console.error(`\x1b[31m✗ marcador nao injetado no RayTracingSystem:\x1b[0m ${marker}`);
  }
}

if (fails === 0) {
  console.log(`\x1b[32m✓ ${files.length} modulos e ${glslFiles.length} arquivos GLSL sem problemas estruturais\x1b[0m`);
} else {
  console.error(`\n\x1b[31m${fails} problema(s)\x1b[0m`);
  process.exit(1);
}
