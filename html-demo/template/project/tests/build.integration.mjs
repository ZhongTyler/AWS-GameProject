import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {hashBytes, projectPath} from '../maintenance/build-support.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = projectPath(project, '.local/build-integration');
fs.mkdirSync(base, {recursive: true});
const fixture = fs.mkdtempSync(path.join(base, 'case-'));
const report = {scope: 'synthetic build pipeline; no real gameplay or user acceptance', checks: [], status: 'failed'};
const file = relative => path.join(fixture, relative);
function write(relative, content) {
  fs.mkdirSync(path.dirname(file(relative)), {recursive: true});
  fs.writeFileSync(file(relative), content);
}
function run(command, id, failurePattern) {
  const result = spawnSync(process.execPath, ['scripts/build.mjs', command, '--id', id],
    {cwd: fixture, encoding: 'utf8', timeout: 30000, windowsHide: true});
  assert.equal(result.status, failurePattern ? 2 : 0, result.stderr || result.stdout || String(result.error));
  if (failurePattern) { assert.match(result.stderr, failurePattern); return null; }
  return JSON.parse(result.stdout);
}
function record(name, check) { check(); report.checks.push({name, passed: true}); }

try {
  for (const relative of ['package.json', 'package-lock.json', 'vite.config.mjs', 'scripts/build.mjs',
    'maintenance/health.mjs', 'maintenance/build-support.mjs', 'maintenance/project-config.json']) {
    write(relative, fs.readFileSync(path.join(project, relative)));
  }
  write('src/index.html', '<!doctype html><meta charset="utf-8"><main id="app"></main><script type="module" src="./main.mjs"></script>');
  write('src/config.mjs', 'export const title = "Synthetic pipeline proof";');
  write('src/main.mjs', 'import {title} from "./config.mjs"; import icon from "../assets/runtime/proof.svg"; import "./style.css"; document.title=title; document.querySelector("#app").textContent=title; document.body.dataset.mode=import.meta.env.MODE; document.body.dataset.external=String(import.meta.env.VITE_HTML_DEMO_UNDECLARED); const img=document.createElement("img"); img.id="asset-proof"; img.src=icon; document.body.append(img);');
  write('src/style.css', 'body { color: rgb(24, 48, 72); background-image: url("../assets/runtime/proof.svg"); }');
  write('assets/runtime/proof.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12" fill="#468"/></svg>');
  const originalMain = fs.readFileSync(file('src/main.mjs'));
  const originalCss = fs.readFileSync(file('src/style.css'));
  const originalConfig = fs.readFileSync(file('src/config.mjs'));
  const originalVite = fs.readFileSync(file('vite.config.mjs'), 'utf8');
  const built = run('build', 'proof');
  report.artifact = built.artifact; report.source_sha256 = built.source_sha256;
  record('fresh candidate verifies and selects', () => { run('verify', 'proof'); run('select', 'proof'); });
  const pointer = fs.readFileSync(file('builds/current.json'));
  record('repeated build is deterministic and reuses immutable output', () => {
    const again = run('build', 'proof'); assert.equal(again.reused, true);
    assert.equal(again.artifact.sha256, built.artifact.sha256);
  });
  record('undeclared environment does not change the production artifact', () => {
    const prior = process.env.VITE_HTML_DEMO_UNDECLARED;
    const priorMode = process.env.NODE_ENV;
    try {
      process.env.VITE_HTML_DEMO_UNDECLARED = 'synthetic-untracked-value';
      process.env.NODE_ENV = 'development';
      assert.equal(run('build', 'proof').artifact.sha256, built.artifact.sha256);
    } finally {
      if (prior === undefined) delete process.env.VITE_HTML_DEMO_UNDECLARED;
      else process.env.VITE_HTML_DEMO_UNDECLARED = prior;
      if (priorMode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = priorMode;
    }
  });
  record('changed sources cannot reuse an existing ID', () => {
    fs.appendFileSync(file('src/config.mjs'), '\n// changed source');
    run('build', 'proof', /stale/); fs.writeFileSync(file('src/config.mjs'), originalConfig);
  });
  record('syntax failure retains diagnostics and preserves current pointer', () => {
    fs.appendFileSync(file('src/main.mjs'), '\nconst = ;');
    run('build', 'syntax-failure', /Failure retained at/);
    fs.writeFileSync(file('src/main.mjs'), originalMain);
    assert.ok(fs.readdirSync(file('builds/failed')).length > 0);
    assert.deepEqual(fs.readFileSync(file('builds/current.json')), pointer);
  });
  record('undeclared imported module is rejected', () => {
    write('outside-input.mjs', 'export const proof = 1;');
    fs.appendFileSync(file('src/main.mjs'), '\nimport "../outside-input.mjs";');
    run('build', 'undeclared-module', /missing from build inputs/);
    fs.writeFileSync(file('src/main.mjs'), originalMain); fs.unlinkSync(file('outside-input.mjs'));
  });
  record('undeclared CSS asset is rejected', () => {
    write('outside-input.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
    fs.appendFileSync(file('src/style.css'), '\nbody { mask-image:url("../outside-input.svg"); }');
    run('build', 'undeclared-css', /missing from build inputs/);
    fs.writeFileSync(file('src/style.css'), originalCss); fs.unlinkSync(file('outside-input.svg'));
  });
  record('sources changing during build cannot become a candidate', () => {
    const mutating = originalVite.replace('plugins: [viteSingleFile()],', 'plugins: [viteSingleFile(), {name:"synthetic-mutation", generateBundle(){fs.appendFileSync("src/config.mjs", "\\n// mutation");}}],');
    assert.notEqual(mutating, originalVite, 'Inspect configured fixture plugin boundary');
    write('vite.config.mjs', 'import fs from "node:fs";\n'+mutating);
    run('build', 'changing-input', /Sources changed during build/);
    write('vite.config.mjs', originalVite); fs.writeFileSync(file('src/config.mjs'), originalConfig);
  });
  record('artifact tampering fails verification', () => {
    const artifact = file('builds/candidates/proof/game.html'); const before = fs.readFileSync(artifact);
    fs.appendFileSync(artifact, '<!-- changed -->'); run('verify', 'proof', /artifact changed/);
    fs.writeFileSync(artifact, before);
  });
  record('another build owner lock is preserved', () => {
    write('.local/build.lock', 'synthetic other owner'); run('build', 'locked', /EEXIST/);
    assert.equal(fs.readFileSync(file('.local/build.lock'), 'utf8'), 'synthetic other owner');
    fs.unlinkSync(file('.local/build.lock'));
  });
  record('active locks resist unlock and an exited owner can be released by token', () => {
    const owner = {pid: process.pid, host: os.hostname(), token: 'active-fixture'};
    write('.local/build.lock', JSON.stringify(owner));
    const attempt = token => spawnSync(process.execPath, ['scripts/build.mjs', 'unlock', '--token', token],
      {cwd: fixture, encoding: 'utf8', timeout: 5000, windowsHide: true});
    assert.match(attempt(owner.token).stderr, /still running/);
    assert.equal(attempt('wrong-token').status, 2);
    const exited = spawnSync(process.execPath, ['-e', ''], {windowsHide: true});
    assert.equal(exited.status, 0);
    owner.pid = exited.pid;
    write('.local/build.lock', JSON.stringify(owner));
    assert.equal(attempt(owner.token).status, 0);
    assert.equal(fs.existsSync(file('.local/build.lock')), false);
  });
  record('restored source and current pointer still verify', () => {
    run('verify', 'proof'); assert.deepEqual(fs.readFileSync(file('builds/current.json')), pointer);
  });
  const artifact = fs.readFileSync(file('builds/candidates/proof/game.html'));
  assert.equal(hashBytes(artifact), built.artifact.sha256);
  record('tool license notices are preserved inside the HTML', () => {
    const match = artifact.toString('utf8').match(/<script type="application\/json" id="demo-build-notices">([\s\S]*?)<\/script>/);
    assert.ok(match); const notices = JSON.parse(match[1]);
    for (const name of ['vite', 'vite-plugin-singlefile']) {
      assert.ok(notices.find(notice => notice.name === name)?.files.some(file => file.text.length > 50));
    }
  });
  fs.writeFileSync(path.join(base, 'standalone.html'), artifact);
  report.proof_html = '.local/build-integration/standalone.html';
  report.status = 'passed';
  assert.equal(path.dirname(fixture), base);
  fs.rmSync(fixture, {recursive: true, force: true});
} catch (error) {
  report.error = error.stack;
  report.retained_fixture = path.relative(project, fixture);
  process.exitCode = 2;
} finally {
  fs.writeFileSync(path.join(base, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
