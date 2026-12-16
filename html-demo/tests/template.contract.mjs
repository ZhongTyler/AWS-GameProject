import test from 'node:test';
import os from 'node:os';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHtmlDemo} from '../create.mjs';
import {checkHtml, checkProject} from '../template/health.mjs';
import {candidatePath, hashBytes, readConfig, snapshotSources, verifyCandidate, writeJsonAtomically}
  from '../template/project/maintenance/build-support.mjs';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('project creation refuses a directory inside the published module', () => {
  const target = path.resolve(source, '../forbidden-project');
  assert.throws(() => createHtmlDemo(target, 'Forbidden', true), /outside the module/);
  assert.equal(fs.existsSync(target), false);
});
const base = path.join(os.tmpdir(), 'aws-html-demo-template-tests');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
fs.mkdirSync(base, {recursive: true});

function fixture(t, initialize = true) {
  const root = fs.mkdtempSync(path.join(base, 'case-'));
  const project = path.join(root, 'SyntheticDemo');
  t.after(() => {
    assert.equal(path.dirname(root), base);
    fs.rmSync(root, {recursive: true, force: true});
  });
  if (initialize) createHtmlDemo(project, 'Synthetic demo fixture', true);
  return {root, project};
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
function html(project, content = '<!doctype html><title>Synthetic fixture</title><script>globalThis.__demoHealthExecuted = true;</script>') {
  const file = path.join(project, 'game.html');
  fs.writeFileSync(file, content);
  const config = read(path.join(project, 'maintenance/project-config.json'));
  config.runtime.entry = 'game.html';
  write(path.join(project, 'maintenance/project-config.json'), config);
  const state = read(path.join(project, 'project-state.json'));
  state.build = {id: 'synthetic-only', implementation_started: true,
    artifact: {file: 'game.html', sha256: hash(fs.readFileSync(file))}};
  write(path.join(project, 'project-state.json'), state);
}
function syntheticCandidate(project) {
  const config = readConfig(project);
  const directory = candidatePath(project, config, 'synthetic');
  fs.mkdirSync(directory, {recursive: true});
  const bytes = Buffer.from('<title>Synthetic build fixture</title><script>const fixture = true;</script>');
  fs.writeFileSync(path.join(directory, 'game.html'), bytes);
  write(path.join(directory, 'build.json'), {schema_version: 1, id: 'synthetic',
    source: snapshotSources(project, config), artifact: {file: 'game.html', bytes: bytes.length, sha256: hashBytes(bytes)}});
  const candidate = verifyCandidate(project, config, 'synthetic');
  writeJsonAtomically(project, config.build.current, {schema_version: 1, id: candidate.id,
    manifest_sha256: candidate.manifest_sha256, artifact: candidate.artifact});
  return candidate;
}

test('preview writes nothing and a new project has twenty-eight files', t => {
  const {project} = fixture(t, false);
  const plan = createHtmlDemo(project, 'Synthetic fixture');
  assert.equal(plan.files.length, 30);
  assert.equal(fs.existsSync(project), false);
});
test('initial health is read-only and does not claim a game exists', async t => {
  const {project} = fixture(t);
  const configPath = path.join(project, 'maintenance/project-config.json');
  const before = fs.readFileSync(configPath);
  const result = await checkProject(project);
  assert.equal(result.machine_status, 'PASS', result.issues.join('\n'));
  assert.equal(result.implementation_started, false);
  assert.equal(result.html_checked, true);
  assert.equal(result.game_executed, false);
  assert.deepEqual(fs.readFileSync(configPath), before);
});

test('merged document roles can share one real file and missing roles fail', async t => {
  const {project} = fixture(t);
  const file = path.join(project, 'maintenance/project-config.json');
  const config = read(file);
  fs.appendFileSync(path.join(project, 'design-baseline.md'), fs.readFileSync(path.join(project, 'decisions-and-issues.md')));
  fs.unlinkSync(path.join(project, 'decisions-and-issues.md'));
  config.documents.decisions = 'design-baseline.md';
  for (const name of ['project-entry.md', 'maintenance/README.md']) {
    const target = path.join(project, name);
    fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replaceAll('decisions-and-issues.md', 'design-baseline.md'));
  }
  write(file, config);
  assert.equal((await checkProject(project)).machine_status, 'PASS');
  delete config.documents.decisions;
  write(file, config);
  assert.match((await checkProject(project)).issues.join('\n'), /Missing document role/);
});

test('source materials and documentation stay outside runtime identity', t => {
  const {project} = fixture(t);
  const config = readConfig(project);
  const before = snapshotSources(project, config).sha256;
  fs.appendFileSync(path.join(project, 'assets/README.md'), '\nSource description');
  fs.mkdirSync(path.join(project, 'assets/source'));
  fs.writeFileSync(path.join(project, 'assets/source/original.txt'), 'unused');
  assert.equal(snapshotSources(project, config).sha256, before);
  fs.writeFileSync(path.join(project, 'assets/runtime/used.txt'), 'used');
  assert.notEqual(snapshotSources(project, config).sha256, before);
});

test('archive index links are checked while historical batch internals stay historical', async t => {
  const {project} = fixture(t);
  const archive = path.join(project, 'archive');
  const batch = path.join(archive, '2026-11-11-fixture');
  fs.mkdirSync(batch);
  fs.writeFileSync(path.join(batch, 'README.md'), '[Old context](removed-original-path.md)');
  fs.appendFileSync(path.join(archive, 'README.md'), '\n[Fixture batch](2026-11-11-fixture/README.md)\n');
  assert.equal((await checkProject(project)).machine_status, 'PASS');
  fs.renameSync(path.join(batch, 'README.md'), path.join(batch, 'retained.md'));
  assert.equal((await checkProject(project)).machine_status, 'FAIL');
});

test('a configured archive index is required and legacy projects can omit the feature', async t => {
  const {project} = fixture(t);
  fs.unlinkSync(path.join(project, 'archive/README.md'));
  assert.equal((await checkProject(project)).machine_status, 'FAIL');
  const configPath = path.join(project, 'maintenance/project-config.json');
  const config = read(configPath);
  delete config.archive;
  write(configPath, config);
  const maintenance = path.join(project, 'maintenance/README.md');
  fs.writeFileSync(maintenance, '# Legacy maintenance');
  fs.writeFileSync(path.join(project, 'builds/README.md'), '# Legacy builds');
  assert.equal((await checkProject(project)).machine_status, 'PASS');
});
test('existing legacy material and host AGENTS are preserved', async t => {
  const {project} = fixture(t, false);
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, 'AGENTS.md'), 'Existing host contract');
  fs.writeFileSync(path.join(project, 'old_mvp.html'), 'Existing historical artifact');
  const result = createHtmlDemo(project, 'Synthetic fixture', true);
  assert.equal(result.files.length, 29);
  assert.ok(fs.existsSync(path.join(project,'balance/README.md')));
  assert.ok(fs.existsSync(path.join(project,'tests/seeded-runner.mjs')));
  assert.deepEqual(result.preserved_existing, ['AGENTS.md']);
  assert.equal(fs.readFileSync(path.join(project, 'AGENTS.md'), 'utf8'), 'Existing host contract');
  assert.equal(fs.readFileSync(path.join(project, 'old_mvp.html'), 'utf8'), 'Existing historical artifact');
  assert.equal((await checkProject(project)).machine_status, 'PASS');
});
test('a managed-file collision rejects before any other file is written', t => {
  const {project} = fixture(t, false);
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, 'verification-and-delivery.md'), 'Existing record');
  assert.throws(() => createHtmlDemo(project, 'Synthetic fixture', true), /Refusing overwrite/);
  assert.deepEqual(fs.readdirSync(project), ['verification-and-delivery.md']);
});
test('an existing initialization lock is respected', t => {
  const {project} = fixture(t, false);
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, '.html-demo-init.lock'), 'other initializer');
  assert.throws(() => createHtmlDemo(project, 'Synthetic fixture', true), /locked/);
  assert.equal(fs.readdirSync(project).length, 1);
});
test('interrupted initialization remains incomplete and retains partial evidence', async t => {
  const {project} = fixture(t, false);
  const original = fs.writeFileSync;
  try {
    fs.writeFileSync = function(file, ...args) {
      if (String(file).endsWith(path.join('maintenance', 'README.md'))) throw new Error('Synthetic IO failure');
      return original.call(fs, file, ...args);
    };
    assert.throws(() => createHtmlDemo(project, 'Synthetic fixture', true), /Initialization incomplete/);
  } finally { fs.writeFileSync = original; }
  assert.equal(fs.existsSync(path.join(project, 'project-entry.md')), true);
  assert.equal(fs.existsSync(path.join(project, 'maintenance/project-config.json')), false);
  assert.equal(fs.existsSync(path.join(project, '.html-demo-init.lock')), false);
  assert.equal((await checkProject(project)).machine_status, 'FAIL');
});
test('linked output parents are refused without writes to their target', t => {
  const {project, root} = fixture(t, false);
  fs.mkdirSync(project);
  const outside = path.join(root, 'other-owner');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(project, 'maintenance'), 'junction');
  assert.throws(() => createHtmlDemo(project, 'Synthetic fixture', true), /owned directory/);
  assert.deepEqual(fs.readdirSync(outside), []);
});
test('two initializers serialize and leave one healthy project', async t => {
  const {project} = fixture(t, false);
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(source, 'create.mjs'), '--project', project,
      '--name', 'Synthetic fixture', '--apply'], {stdio: 'ignore', windowsHide: true});
    child.on('error', reject); child.on('exit', resolve);
  });
  assert.deepEqual((await Promise.all([run(), run()])).sort(), [0, 2]);
  assert.equal((await checkProject(project)).machine_status, 'PASS');
});
test('the copied project checks through its own local entry', t => {
  const {project} = fixture(t);
  const result = spawnSync(process.execPath, [path.join(project, 'maintenance/health.mjs')],
    {cwd: project, encoding: 'utf8', timeout: 10000, windowsHide: true});
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(JSON.parse(result.stdout).machine_status, 'PASS');
});
test('Git staging preserves shipped HTML and evidence bytes', t => {
  const {project} = fixture(t);
  const artifact = Buffer.from('<!doctype html>\r\n<title>Synthetic CRLF fixture</title>\r\n');
  const evidence = Buffer.from('{"synthetic":true}\r\n');
  fs.writeFileSync(path.join(project, 'game.html'), artifact);
  fs.mkdirSync(path.join(project, 'evidence'));
  fs.writeFileSync(path.join(project, 'evidence/result.json'), evidence);
  fs.writeFileSync(path.join(project, 'src/exact-fixture.js'), artifact);
  const git = (...args) => {
    const result = spawnSync('git', ['-c', 'safe.directory='+project, '-c', 'core.autocrlf=true', '-C', project, ...args]);
    assert.equal(result.status, 0, result.stderr?.toString());
    return result.stdout;
  };
  git('init', '--quiet');
  git('add', '--', '.gitattributes', 'game.html', 'evidence/result.json', 'src/exact-fixture.js');
  assert.deepEqual(git('show', ':game.html'), artifact);
  assert.deepEqual(git('show', ':evidence/result.json'), evidence);
  assert.deepEqual(git('show', ':src/exact-fixture.js'), artifact);
});
test('HTML is parsed without executing its game script', async t => {
  const {project} = fixture(t); html(project);
  const result = await checkProject(project);
  assert.equal(result.machine_status, 'PASS', result.issues.join('\n'));
  assert.equal(result.html_checked, true);
  assert.equal(globalThis.__demoHealthExecuted, undefined);
});
test('missing unquoted resource references are detected', async t => {
  const {project} = fixture(t); html(project, '<img src=missing.png>');
  assert.equal((await checkProject(project)).machine_status, 'FAIL');
});
test('HTML comments and JSON scripts are handled as non-executing content', async t => {
  const {project} = fixture(t);
  html(project, '<!-- <script src="https://invalid.test/x.js"></script> --><script type=application/json>{"not": "JavaScript"}</script>');
  assert.equal((await checkProject(project)).machine_status, 'PASS');
});
test('offline external resources are refused', async t => {
  const {project} = fixture(t); html(project, '<script src="https://invalid.test/x.js"></script>');
  assert.match((await checkProject(project)).issues.join('\n'), /external reference/);
});
test('classic and module script syntax failures are detected', async t => {
  const {project} = fixture(t);
  for (const type of ['', ' type=module']) {
    html(project, '<script'+type+'>const broken = ;</script>');
    assert.equal((await checkProject(project)).machine_status, 'FAIL');
  }
});
test('valid local module sources and URL suffixes can be checked', async t => {
  const {project} = fixture(t);
  fs.writeFileSync(path.join(project, 'game.mjs'), 'export const fixture = 1;');
  html(project, '<script type=module src="game.mjs?v=1"></script>');
  assert.equal((await checkProject(project)).machine_status, 'PASS');
});
test('local links and resource paths remain inside the project', async t => {
  const {project, root} = fixture(t);
  fs.writeFileSync(path.join(root, 'other-owner.js'), 'const secret = 1;');
  html(project, '<script src="../other-owner.js"></script>');
  assert.equal((await checkProject(project)).machine_status, 'FAIL');
});
test('a missing maintenance document fails', async t => {
  const {project} = fixture(t);
  fs.renameSync(path.join(project, 'design-baseline.md'), path.join(project, 'retained-design.md'));
  assert.equal((await checkProject(project)).machine_status, 'FAIL');
});
test('copied validator drift is rejected before import', async t => {
  const {project} = fixture(t);
  fs.appendFileSync(path.join(project, 'maintenance/vendor/prototype-project.mjs'), '\nthrow new Error("Must never import drift");');
  assert.match((await checkProject(project)).issues.join('\n'), /Source drift/);
});
test('health checker drift is detected by the unchanged source check', async t => {
  const {project} = fixture(t);
  fs.appendFileSync(path.join(project, 'maintenance/health.mjs'), '\n// Synthetic local drift.');
  assert.match((await checkProject(project)).issues.join('\n'), /Source drift: maintenance\/health.mjs/);
});
test('maintenance self-review routing and version metadata survive creation', t => {
  const {project} = fixture(t);
  const descriptor = read(path.join(source, 'template.json'));
  assert.equal(read(path.join(project, 'maintenance/project-config.json')).template.version, descriptor.version);
  assert.equal(read(path.join(source, 'validation.json')).template.version, descriptor.version);
  assert.ok(fs.readFileSync(path.join(source, 'README.md'), 'utf8').includes('版本 '+descriptor.version+'。'));
  assert.ok(fs.readFileSync(path.join(project, 'AGENTS.md'), 'utf8')
    .includes('(maintenance/README.md#维护流程自身的维护)'));
  assert.ok(fs.readFileSync(path.join(project, 'maintenance/README.md'), 'utf8')
    .includes('## 维护流程自身的维护'));
});
test('a declared artifact stays bound to its actual bytes', async t => {
  const {project} = fixture(t); html(project);
  fs.appendFileSync(path.join(project, 'game.html'), '<!-- changed -->');
  assert.match((await checkProject(project)).issues.join('\n'), /artifact hash changed/);
});
test('a V1 claim still requires F2S evidence, not just an HTML file', async t => {
  const {project} = fixture(t); html(project);
  const file = path.join(project, 'project-state.json');
  const state = read(file); state.stage = 'v1'; write(file, state);
  assert.equal((await checkProject(project)).machine_status, 'FAIL');
});
test('the generated project ships runnable pipeline tests without installed build dependencies', t => {
  const {project} = fixture(t);
  const result = spawnSync(process.execPath, ['--test', 'tests/pipeline.test.mjs'],
    {cwd: project, encoding: 'utf8', timeout: 15000, windowsHide: true});
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
test('selected candidate sources are checked for staleness', async t => {
  const {project} = fixture(t); syntheticCandidate(project);
  assert.equal((await checkProject(project)).machine_status, 'PASS');
  fs.appendFileSync(path.join(project, 'src/config.mjs'), '\n// Synthetic source change');
  assert.match((await checkProject(project)).issues.join('\n'), /stale/);
});
test('F2S build identity follows the selected artifact', async t => {
  const {project} = fixture(t); const candidate = syntheticCandidate(project);
  const statePath = path.join(project, 'project-state.json'); const state = read(statePath);
  state.build = {id: candidate.id, implementation_started: true, artifact: candidate.artifact};
  write(statePath, state);
  assert.equal((await checkProject(project)).machine_status, 'PASS');
  state.build.id = 'other-build'; write(statePath, state);
  assert.match((await checkProject(project)).issues.join('\n'), /build ID/);
});
test('build declarations must cover their real entry and pipeline', t => {
  const {project} = fixture(t); const configPath = path.join(project, 'maintenance/project-config.json');
  const config = read(configPath); config.build.inputs = ['assets']; write(configPath, config);
  assert.throws(() => readConfig(project), /input declaration misses/);
});
test('malformed current-candidate pointers fail health', async t => {
  const {project} = fixture(t); syntheticCandidate(project);
  const pointer = path.join(project, 'builds/current.json'); const current = read(pointer);
  current.manifest_sha256 = 'invalid'; write(pointer, current);
  assert.match((await checkProject(project)).issues.join('\n'), /pointer changed/);
});
test('legacy maintenance-only configuration remains readable', async t => {
  const {project} = fixture(t); const file = path.join(project, 'maintenance/project-config.json');
  const config = read(file); delete config.build;
  config.template.version = '0.1.1'; config.runtime.entry = null;
  write(file, config);
  const result = await checkProject(project);
  assert.equal(result.machine_status, 'PASS'); assert.equal(result.html_checked, false);
});
test('standalone validation refuses a sibling resource even when it exists', t => {
  const {project} = fixture(t);
  fs.writeFileSync(path.join(project, 'helper.js'), 'const synthetic = true;');
  fs.writeFileSync(path.join(project, 'final.html'), '<script src="helper.js"></script>');
  assert.throws(() => checkHtml(project, 'final.html', true, true), /local dependency/);
});
test('build-helper drift is checked before consuming candidate data', async t => {
  const {project} = fixture(t);
  fs.appendFileSync(path.join(project, 'maintenance/build-support.mjs'), '\n// Synthetic helper drift');
  assert.match((await checkProject(project)).issues.join('\n'), /Source drift: maintenance\/build-support/);
});
