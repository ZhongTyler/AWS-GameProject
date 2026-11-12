import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {checkHtml} from '../maintenance/health.mjs';
import {candidatePath, currentCandidate, hashBytes, projectPath, readConfig, requireValue,
  snapshotSources, verifyCandidate, writeJsonAtomically} from '../maintenance/build-support.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function installedPackage(name) {
  let folder = path.dirname(require.resolve(name));
  while (folder !== path.dirname(folder)) {
    const file = path.join(folder, 'package.json');
    if (fs.existsSync(file)) {
      const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (metadata.name === name) return {metadata, folder};
    }
    folder = path.dirname(folder);
  }
  throw new Error('Installed package identity missing: ' + name);
}

async function build(config, requestedId) {
  const declaration = JSON.parse(fs.readFileSync(projectPath(root, 'package.json'), 'utf8'));
  const toolchain = {node: process.versions.node,
    npm: process.env.npm_config_user_agent?.match(/npm\/([\d.]+)/)?.[1] || null, mode: 'production'};
  const notices = [];
  for (const name of ['vite', 'vite-plugin-singlefile']) {
    const {metadata, folder} = installedPackage(name);
    toolchain[name] = metadata.version;
    requireValue(toolchain[name] === declaration.devDependencies[name], 'Installed version differs from pinned package: ' + name);
    const licenses = fs.readdirSync(folder).filter(file => /^(?:licen[cs]e|copying)(?:[.-].+)?$/i.test(file) &&
      fs.statSync(path.join(folder, file)).isFile()).sort();
    requireValue(licenses.length > 0, 'Dependency license source missing: ' + name);
    notices.push({name, version: metadata.version, license: metadata.license,
      files: licenses.map(file => ({file, text: fs.readFileSync(path.join(folder, file), 'utf8')}))});
  }
  for (const file of config.build.notice_files || []) notices.push({name: file,
    files: [{file, text: fs.readFileSync(projectPath(root, file), 'utf8')}]});
  const source = snapshotSources(root, config);
  const id = requestedId || 'source-' + source.sha256.slice(0, 12);
  const destination = candidatePath(root, config, id);
  const previous = fs.existsSync(destination) ? verifyCandidate(root, config, id) : null;
  const stage = projectPath(root, 'builds/.tmp/' + crypto.randomUUID());
  fs.mkdirSync(stage, {recursive: true});
  try {
    process.env.NODE_ENV = 'production';
    const {build: viteBuild} = await import('vite');
    const declaredInputs = new Set(source.files.map(file => file.file));
    const inputAudit = {name: 'html-demo-declared-inputs', generateBundle() {
      for (const watched of this.getWatchFiles()) {
        const file = watched.split('?')[0];
        if (!path.isAbsolute(file) || !fs.existsSync(file)) continue;
        const relative = path.relative(root, fs.realpathSync(file)).replaceAll('\\', '/');
        if (relative.split('/').includes('node_modules')) continue;
        projectPath(root, relative);
        requireValue(declaredInputs.has(relative), 'Bundled file missing from build inputs: ' + relative);
      }
    }};
    await viteBuild({configFile: projectPath(root, config.build.config), mode: 'production',
      root: path.dirname(projectPath(root, config.build.entry)), logLevel: 'warn',
      plugins: [inputAudit],
      build: {outDir: stage, emptyOutDir: false, rollupOptions: {input: projectPath(root, config.build.entry)}}});
    const files = fs.readdirSync(stage);
    requireValue(files.length === 1 && /\.html$/i.test(files[0]), 'Build must emit exactly one standalone HTML');
    const artifact = path.join(stage, 'game.html');
    if (files[0] !== 'game.html') fs.renameSync(path.join(stage, files[0]), artifact);
    const html = fs.readFileSync(artifact, 'utf8');
    const position = html.toLowerCase().lastIndexOf('</body>');
    const insertAt = position < 0 ? html.length : position;
    const noticeData = '<script type="application/json" id="demo-build-notices">' +
      JSON.stringify(notices).replaceAll('<', '\\u003c') + '</script>\n';
    fs.writeFileSync(artifact, html.slice(0, insertAt) + noticeData + html.slice(insertAt));
    checkHtml(root, path.relative(root, artifact).replaceAll('\\', '/'), config.runtime.offline, true);
    requireValue(snapshotSources(root, config).sha256 === source.sha256, 'Sources changed during build');
    const bytes = fs.readFileSync(artifact);
    const identity = {file: 'game.html', bytes: bytes.length, sha256: hashBytes(bytes)};
    if (previous) {
      requireValue(previous.artifact.sha256 === identity.sha256, 'Rebuild differs from immutable candidate');
      fs.unlinkSync(artifact);
      fs.rmdirSync(stage);
      return {...previous, reused: true};
    }
    const receipt = {schema_version: 1, id, created_utc: new Date().toISOString(), source, toolchain,
      notice_sha256: hashBytes(JSON.stringify(notices)),
      artifact: identity, validation: 'build and static checks only; runtime and gameplay evidence remain with project'};
    fs.writeFileSync(path.join(stage, 'build.json'), JSON.stringify(receipt, null, 2) + '\n', {flag: 'wx'});
    fs.mkdirSync(path.dirname(destination), {recursive: true});
    fs.renameSync(stage, destination);
    return verifyCandidate(root, config, id);
  } catch (error) {
    if (fs.existsSync(stage)) {
      const failure = projectPath(root, 'builds/failed/' + path.basename(stage));
      fs.mkdirSync(path.dirname(failure), {recursive: true});
      fs.writeFileSync(path.join(stage, 'failure.json'), JSON.stringify({id, source_sha256: source.sha256, error: error.message}, null, 2) + '\n');
      fs.renameSync(stage, failure);
      error.message += '\nFailure retained at ' + path.relative(root, failure);
    }
    throw error;
  }
}

async function run() {
  const [command, ...args] = process.argv.slice(2);
  requireValue(['build', 'verify', 'select', 'unlock'].includes(command), 'Use build, verify, select or unlock');
  const option = command === 'unlock' ? '--token' : '--id';
  requireValue(args.length === 0 || args.length === 2 && args[0] === option, 'Expected ' + option + ' <value>');
  const id = args[1];
  const config = readConfig(root);
  const lock = projectPath(root, '.local/build.lock');
  if (command === 'unlock') {
    const owner = JSON.parse(fs.readFileSync(lock, 'utf8'));
    requireValue(id && owner.token === id && owner.host === os.hostname() && Number.isInteger(owner.pid) && owner.pid > 0,
      'Lock identity must match this host and the explicit token');
    let alive = true;
    try { process.kill(owner.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; else throw error; }
    requireValue(!alive, 'Lock owner is still running; preserve the lock');
    requireValue(JSON.parse(fs.readFileSync(lock, 'utf8')).token === id, 'Lock owner changed');
    fs.unlinkSync(lock);
    console.log(JSON.stringify({command, released: true, owner}));
    return;
  }
  fs.mkdirSync(path.dirname(lock), {recursive: true});
  const token = crypto.randomUUID();
  try {
    fs.writeFileSync(lock, JSON.stringify({token, pid: process.pid, host: os.hostname(), started_utc: new Date().toISOString(), command}), {flag: 'wx'});
  } catch (error) {
    if (error.code === 'EEXIST') error.message += '\nInspect .local/build.lock and follow maintenance recovery before retrying.';
    throw error;
  }
  try {
    let result;
    if (command === 'build') result = await build(config, id);
    else {
      result = id ? verifyCandidate(root, config, id) : currentCandidate(root, config);
      requireValue(result, 'Specify --id or select a current candidate first');
      if (command === 'select') writeJsonAtomically(root, config.build.current, {
        schema_version: 1, id: result.id, manifest_sha256: result.manifest_sha256, artifact: result.artifact,
      });
    }
    console.log(JSON.stringify({command, id: result.id, artifact: result.artifact,
      source_sha256: result.receipt.source.sha256, reused: result.reused || false}, null, 2));
  } finally {
    if (fs.existsSync(lock) && JSON.parse(fs.readFileSync(lock, 'utf8')).token === token) fs.unlinkSync(lock);
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 2; });
