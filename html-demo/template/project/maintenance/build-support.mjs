import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const hashBytes = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export const requireValue = (condition, message) => { if (!condition) throw new Error(message); };

export function projectPath(root, relative) {
  requireValue(typeof relative === 'string' && relative.length > 0 && !path.isAbsolute(relative) &&
    !relative.includes(':') && !relative.split(/[\\/]/).some(part => ['..', '.', ''].includes(part)),
  'Unsafe project path: ' + relative);
  const result = path.resolve(root, relative);
  let ancestor = result;
  while (!fs.existsSync(ancestor)) ancestor = path.dirname(ancestor);
  const inside = path.relative(fs.realpathSync(root), fs.realpathSync(ancestor));
  requireValue(inside !== '..' && !inside.startsWith('..' + path.sep) && !path.isAbsolute(inside),
    'Project path leaves its owner: ' + relative);
  return result;
}

export function readConfig(root) {
  const config = JSON.parse(fs.readFileSync(projectPath(root, 'maintenance/project-config.json'), 'utf8'));
  requireValue(config.schema_version === 1 && config.build?.adapter === 'vite-singlefile', 'Unsupported build adapter');
  requireValue(Array.isArray(config.build.inputs) && config.build.inputs.length > 0 &&
    typeof config.runtime.offline === 'boolean', 'Build inputs and runtime declaration required');
  requireValue(config.build.notice_files === undefined || Array.isArray(config.build.notice_files), 'Notice files must be a list');
  for (const file of [config.build.entry, config.build.config, config.build.output_root, config.build.current]) projectPath(root, file);
  for (const file of [config.build.entry, config.build.config, 'package.json', 'package-lock.json',
    'scripts/build.mjs', 'maintenance/build-support.mjs', 'maintenance/health.mjs', ...(config.build.notice_files || [])]) {
    requireValue(config.build.inputs.some(input => file === input || file.startsWith(input + '/')),
      'Build input declaration misses ' + file);
  }
  for (const input of config.build.inputs) {
    projectPath(root, input);
    requireValue(![config.build.output_root, config.build.current].some(output =>
      output === input || output.startsWith(input + '/')), 'Build output overlaps source inputs');
  }
  return config;
}

export function snapshotSources(root, config) {
  const files = new Map();
  function visit(relative) {
    const file = projectPath(root, relative);
    const status = fs.lstatSync(file);
    requireValue(!status.isSymbolicLink(), 'Build inputs must be independent local files: ' + relative);
    if (status.isDirectory()) {
      requireValue(!['.git', 'node_modules', '.local', 'builds'].includes(path.basename(file)), 'Generated/private directory in build inputs');
      for (const name of fs.readdirSync(file).sort()) visit(relative + '/' + name);
    } else {
      requireValue(status.isFile(), 'Unsupported build input: ' + relative);
      const bytes = fs.readFileSync(file);
      files.set(relative.replaceAll('\\', '/'), {file: relative.replaceAll('\\', '/'), bytes: bytes.length, sha256: hashBytes(bytes)});
    }
  }
  for (const relative of config.build.inputs) visit(relative);
  const source = {configuration: {build: config.build, offline: config.runtime.offline},
    files: [...files.values()].sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0)};
  return {...source, sha256: hashBytes(JSON.stringify(source))};
}

export function candidatePath(root, config, id) {
  requireValue(typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(id), 'Invalid build ID');
  return projectPath(root, config.build.output_root + '/' + id);
}

export function verifyCandidate(root, config, id, fresh = true) {
  const directory = candidatePath(root, config, id);
  requireValue(fs.readdirSync(directory).sort().join(',') === 'build.json,game.html', 'Candidate inventory changed');
  const manifest = path.join(directory, 'build.json');
  const receipt = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  requireValue(receipt.schema_version === 1 && receipt.id === id && receipt.artifact?.file === 'game.html', 'Candidate identity mismatch');
  requireValue(Array.isArray(receipt.source?.files) && receipt.source.configuration, 'Candidate source receipt missing');
  const declared = {configuration: receipt.source.configuration, files: receipt.source.files};
  requireValue(hashBytes(JSON.stringify(declared)) === receipt.source.sha256, 'Source receipt changed');
  const artifact = path.join(directory, 'game.html');
  const bytes = fs.readFileSync(artifact);
  requireValue(bytes.length === receipt.artifact.bytes && hashBytes(bytes) === receipt.artifact.sha256, 'Candidate artifact changed');
  if (receipt.notice_sha256) {
    const notices = bytes.toString('utf8').match(/<script type="application\/json" id="demo-build-notices">([\s\S]*?)<\/script>/);
    requireValue(notices && hashBytes(JSON.stringify(JSON.parse(notices[1]))) === receipt.notice_sha256,
      'Embedded notice receipt changed');
  }
  if (fresh) requireValue(snapshotSources(root, config).sha256 === receipt.source.sha256, 'Candidate is stale for current sources');
  return {id, receipt, manifest_sha256: hashBytes(fs.readFileSync(manifest)),
    artifact: {file: path.relative(root, artifact).replaceAll('\\', '/'), sha256: receipt.artifact.sha256}};
}

export function currentCandidate(root, config) {
  const pointer = projectPath(root, config.build.current);
  if (!fs.existsSync(pointer)) return null;
  const selected = JSON.parse(fs.readFileSync(pointer, 'utf8'));
  requireValue(selected.schema_version === 1, 'Unsupported current candidate');
  const candidate = verifyCandidate(root, config, selected.id);
  requireValue(selected.manifest_sha256 === candidate.manifest_sha256 &&
    selected.artifact?.file === candidate.artifact.file && selected.artifact.sha256 === candidate.artifact.sha256,
  'Current candidate pointer changed');
  return candidate;
}

export function writeJsonAtomically(root, relative, value) {
  const target = projectPath(root, relative);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  const temporary = target + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', {flag: 'wx'});
  fs.renameSync(temporary, target);
}
