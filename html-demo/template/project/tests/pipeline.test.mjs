import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {candidatePath, currentCandidate, hashBytes, projectPath, snapshotSources,
  verifyCandidate, writeJsonAtomically} from '../maintenance/build-support.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = projectPath(project, '.local/pipeline-tests');
fs.mkdirSync(base, {recursive: true});
function fixture(t) {
  const root = fs.mkdtempSync(path.join(base, 'case-'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src/index.html'), '<title>Synthetic pipeline fixture</title>');
  const config = {build: {inputs: ['src'], output_root: 'builds/candidates', current: 'builds/current.json'}, runtime: {offline: true}};
  t.after(() => { assert.equal(path.dirname(root), base); fs.rmSync(root, {recursive: true, force: true}); });
  return {root, config};
}
function candidate(root, config) {
  const directory = candidatePath(root, config, 'synthetic');
  fs.mkdirSync(directory, {recursive: true});
  const bytes = Buffer.from('<title>Synthetic output</title>');
  fs.writeFileSync(path.join(directory, 'game.html'), bytes);
  const receipt = {schema_version: 1, id: 'synthetic', source: snapshotSources(root, config),
    artifact: {file: 'game.html', bytes: bytes.length, sha256: hashBytes(bytes)}};
  fs.writeFileSync(path.join(directory, 'build.json'), JSON.stringify(receipt));
  return verifyCandidate(root, config, 'synthetic');
}
test('source snapshot is deterministic and excludes unconfigured outputs and notes', t => {
  const {root, config} = fixture(t);
  const before = snapshotSources(root, config);
  fs.writeFileSync(path.join(root, 'notes.md'), 'Synthetic non-source note');
  fs.mkdirSync(path.join(root, 'builds'));
  assert.deepEqual(snapshotSources(root, config), before);
});
test('source changes invalidate a previously built candidate', t => {
  const {root, config} = fixture(t); candidate(root, config);
  fs.appendFileSync(path.join(root, 'src/index.html'), '<!-- changed -->');
  assert.throws(() => verifyCandidate(root, config, 'synthetic'), /stale/);
});
test('candidate bytes and receipt identity are checked', t => {
  const {root, config} = fixture(t); candidate(root, config);
  fs.appendFileSync(path.join(root, 'builds/candidates/synthetic/game.html'), 'changed');
  assert.throws(() => verifyCandidate(root, config, 'synthetic'), /artifact changed/);
});
test('selecting a candidate has a verified single pointer', t => {
  const {root, config} = fixture(t); const built = candidate(root, config);
  writeJsonAtomically(root, config.build.current, {schema_version: 1, id: built.id,
    manifest_sha256: built.manifest_sha256, artifact: built.artifact});
  assert.equal(currentCandidate(root, config).id, 'synthetic');
  writeJsonAtomically(root, config.build.current, {schema_version: 1, id: built.id,
    manifest_sha256: 'invalid', artifact: built.artifact});
  assert.throws(() => currentCandidate(root, config), /pointer changed/);
});
test('paths and build IDs stay inside the project', t => {
  const {root, config} = fixture(t);
  assert.throws(() => projectPath(root, '../other-owner'), /Unsafe/);
  assert.throws(() => candidatePath(root, config, '../../other-owner'), /Invalid build ID/);
});
test('embedded notice identity is verified against its receipt', t => {
  const {root, config} = fixture(t); candidate(root, config);
  const directory = path.join(root, 'builds/candidates/synthetic');
  const bytes = Buffer.from('<script type="application/json" id="demo-build-notices">[]</script>');
  fs.writeFileSync(path.join(directory, 'game.html'), bytes);
  const receipt = JSON.parse(fs.readFileSync(path.join(directory, 'build.json'), 'utf8'));
  receipt.artifact = {file: 'game.html', bytes: bytes.length, sha256: hashBytes(bytes)};
  receipt.notice_sha256 = 'invalid';
  fs.writeFileSync(path.join(directory, 'build.json'), JSON.stringify(receipt));
  assert.throws(() => verifyCandidate(root, config, 'synthetic'), /notice receipt changed/);
});
