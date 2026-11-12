import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';

const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };

function localPath(root, relative) {
  requireValue(typeof relative === 'string' && relative.length > 0 &&
    !path.isAbsolute(relative) && !relative.includes(':') &&
    !relative.split(/[\\/]/).some(part => part === '..' || part === ''), 'Unsafe project path: ' + relative);
  const target = fs.realpathSync(path.join(root, relative));
  const inside = path.relative(fs.realpathSync(root), target);
  requireValue(inside !== '..' && !inside.startsWith('..' + path.sep) && !path.isAbsolute(inside), 'Path leaves project: ' + relative);
  return target;
}

function checkLinks(root, file) {
  const content = fs.readFileSync(localPath(root, file), 'utf8').replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
  let count = 0;
  for (const match of content.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
    const value = match[1].trim().replace(/^<|>$/g, '').split('#')[0];
    if (!value || /^[a-z][a-z\d+.-]*:/i.test(value)) continue;
    const relative = path.relative(root, path.resolve(root, path.dirname(file), decodeURIComponent(value)));
    localPath(root, relative);
    count++;
  }
  return count;
}

function syntax(source, module, name) {
  if (!module) {
    new vm.Script(source, {filename: name});
    return;
  }
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: source, encoding: 'utf8', timeout: 5000, windowsHide: true,
  });
  requireValue(result.status === 0, 'Module syntax failed: ' + name + '\n' + (result.stderr || result.error));
}

function htmlElements(html) {
  const tags = /<!--[\s\S]*?-->|<(script|link|img|audio|video|source|iframe)\b((?:"[^"]*"|'[^']*'|[^'"<>])*)>/gi;
  const elements = [];
  let match;
  while ((match = tags.exec(html))) {
    if (!match[1]) continue;
    const tag = match[1].toLowerCase();
    const attributes = {};
    for (const attribute of match[2].matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      const key = attribute[1].toLowerCase();
      if (!(key in attributes)) attributes[key] = attribute[2] ?? attribute[3] ?? attribute[4] ?? '';
    }
    let body = '';
    if (tag === 'script') {
      const ending = /<\/script\s*>/gi;
      ending.lastIndex = tags.lastIndex;
      const close = ending.exec(html);
      requireValue(close, 'Unclosed script element');
      body = html.slice(tags.lastIndex, close.index);
      tags.lastIndex = ending.lastIndex;
    }
    elements.push({tag, attributes, body});
  }
  return elements;
}

export function checkHtml(root, entry, offline, singleFile = false) {
  const elements = htmlElements(fs.readFileSync(localPath(root, entry), 'utf8'));
  let references = 0;
  let scripts = 0;
  for (const element of elements) {
    const value = element.attributes.src || (element.tag === 'link' ? element.attributes.href : null);
    if (!value) continue;
    if (/^(?:https?:)?\/\//i.test(value)) {
      requireValue(!offline, 'Offline HTML has external reference: ' + value);
      continue;
    }
    if (/^(?:data:|#)/i.test(value)) continue;
    requireValue(!singleFile, 'Standalone HTML still has a local dependency: ' + value);
    requireValue(!value.startsWith('/'), 'HTML reference needs a project-relative path: ' + value);
    const relative = path.relative(root, path.resolve(root, path.dirname(entry), decodeURIComponent(value.split(/[?#]/)[0])));
    localPath(root, relative);
    references++;
  }
  for (const element of elements.filter(element => element.tag === 'script')) {
    const type = element.attributes.type?.toLowerCase();
    if (type && !['module', 'text/javascript', 'application/javascript'].includes(type)) continue;
    const source = element.attributes.src;
    if (source && /^(?:(?:https?:)?\/\/|data:)/i.test(source)) continue;
    const content = source ? fs.readFileSync(localPath(root, path.relative(root,
      path.resolve(root, path.dirname(entry), decodeURIComponent(source.split(/[?#]/)[0])))), 'utf8') : element.body;
    syntax(content, type === 'module', source || entry + ':inline');
    scripts++;
  }
  return {direct_references: references, scripts_parsed: scripts};
}

export async function checkProject(project) {
  const root = path.resolve(project);
  const result = {machine_status: 'FAIL', writes: false, game_executed: false,
    html_checked: false, implementation_started: false, checks: {}, issues: [],
    manual_review: ['Current design and actual decisions', 'Real input, complete loop and recovery',
      'Visual feedback, audio listening and actual user recognition']};
  try {
    requireValue(!fs.existsSync(path.join(root, '.html-demo-init.lock')), 'Project initialization is still locked');
    const config = JSON.parse(fs.readFileSync(localPath(root, 'maintenance/project-config.json'), 'utf8'));
    requireValue(config.schema_version === 1 && config.template?.id === 'html-demo' &&
      typeof config.template.version === 'string', 'Unsupported template configuration');
    const required = ['maintenance/health.mjs', 'maintenance/vendor/prototype-project.mjs'];
    if (config.build) required.push('maintenance/build-support.mjs', 'scripts/build.mjs');
    for (const file of required) {
      requireValue(/^[a-f\d]{64}$/.test(config.sources?.[file] || ''), 'Missing source fingerprint: ' + file);
      requireValue(digest(fs.readFileSync(localPath(root, file))) === config.sources[file], 'Source drift: ' + file);
    }
    result.checks.fixed_sources = required.length;
    const {checkState} = await import(pathToFileURL(localPath(root, required[1])).href);
    const state = JSON.parse(fs.readFileSync(localPath(root, config.state), 'utf8'));
    requireValue(state.project_name === config.project_name && state.lifecycle === 'single-file', 'Project identity or lifecycle mismatch');
    result.checks.f2s_state = checkState(root, state);
    result.declared_stage = state.stage;
    result.implementation_started = state.build.implementation_started;
    const roles = ['entry', 'design', 'decisions', 'verification', 'maintenance'];
    const mapping = config.documents || {entry: 'project-entry.md', design: 'design-baseline.md',
      decisions: 'decisions-and-issues.md', verification: 'verification-and-delivery.md', maintenance: 'maintenance/README.md'};
    const documents = [...new Set(roles.map(role => {
      requireValue(typeof mapping[role] === 'string' && mapping[role].length > 0, 'Missing document role: ' + role);
      return mapping[role];
    }))];
    if (config.archive) documents.push(config.archive.index);
    result.checks.local_links = documents.reduce((total, file) => total + checkLinks(root, file), 0);
    requireValue(typeof config.runtime?.offline === 'boolean', 'Runtime offline declaration required');
    requireValue(config.runtime.entry !== null || !state.build.implementation_started, 'Configure runtime.entry before implementation');
    if (config.runtime.entry !== null) {
      requireValue(typeof config.runtime.entry === 'string' && /\.html?$/i.test(config.runtime.entry), 'HTML runtime entry required');
      result.checks.html = checkHtml(root, config.runtime.entry, config.runtime.offline);
      result.html_checked = true;
    }
    let selected = null;
    if (config.build) {
      const {readConfig, currentCandidate} = await import(pathToFileURL(localPath(root, 'maintenance/build-support.mjs')).href);
      selected = currentCandidate(root, readConfig(root));
      result.checks.current_candidate = selected ? {id: selected.id, artifact: selected.artifact} : null;
      if (selected) checkHtml(root, selected.artifact.file, config.runtime.offline, true);
      requireValue(state.stage === 'internal' || selected, 'Select a verified candidate before declaring V1 or delivery');
    }
    if (state.build.artifact) {
      const expected = selected?.artifact.file || config.runtime.entry;
      requireValue(expected !== null && localPath(root, state.build.artifact.file) ===
        localPath(root, expected), 'Build artifact and selected runtime entry differ');
      if (selected) requireValue(state.build.id === selected.id, 'F2S build ID differs from selected candidate');
      requireValue(digest(fs.readFileSync(localPath(root, state.build.artifact.file))) === state.build.artifact.sha256,
        'Declared artifact hash changed');
    }
    result.template_version = config.template.version;
    result.machine_status = 'PASS';
  } catch (error) {
    result.issues.push(error.message);
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await checkProject(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  process.exitCode = result.machine_status === 'PASS' ? 0 : 2;
}
