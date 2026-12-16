import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {initialState, initProject} from './support/fromdemotospec/scripts/prototype-project.mjs';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(SOURCE, '..');
const F2S = path.join(SOURCE, 'support/fromdemotospec');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };

function checkTarget(target, files) {
  let ancestor = target;
  while (!fs.existsSync(ancestor)) ancestor = path.dirname(ancestor);
  requireValue(fs.statSync(ancestor).isDirectory(), 'Project ancestor must be a directory');
  const realAncestor = fs.realpathSync(ancestor);
  const sameAncestor = process.platform === 'win32'
    ? realAncestor.toLowerCase() === ancestor.toLowerCase() : realAncestor === ancestor;
  requireValue(sameAncestor, 'Project ancestor resolves through a link');
  requireValue(!fs.lstatSync(target, {throwIfNoEntry: false})?.isSymbolicLink(), 'Project target is a link');
  const relative = path.relative(WORKSPACE, target);
  const outsideModule = relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative);
  requireValue(outsideModule && target !== path.dirname(path.dirname(SOURCE)), 'Choose a project directory outside the module');
  for (const file of files) {
    const output = path.join(target, file);
    requireValue(!fs.lstatSync(output, {throwIfNoEntry: false}), 'Refusing overwrite: ' + file);
    let parent = path.dirname(output);
    while (parent !== target) {
      const status = fs.lstatSync(parent, {throwIfNoEntry: false});
      requireValue(!status || status.isDirectory() && !status.isSymbolicLink(), 'Output parent is not an owned directory: ' + parent);
      parent = path.dirname(parent);
    }
  }
}

export function createHtmlDemo(project, name, apply = false) {
  const [major, minor] = process.versions.node.split('.').map(Number);
  requireValue(major === 20 && minor >= 19 || major === 22 && minor >= 12 || major > 22,
    'Node.js 20.19 or 22.12 and newer supported lines required');
  const target = path.resolve(project);
  const descriptor = JSON.parse(fs.readFileSync(path.join(SOURCE, 'template.json'), 'utf8'));
  const f2s = initProject(target, name, 'single-file');
  const outputs = f2s.files.map(file => ({file, content: file === 'project-state.json'
    ? JSON.stringify(initialState(name, 'single-file'), null, 2) + '\n'
    : fs.readFileSync(path.join(F2S, 'templates', file), 'utf8').replaceAll('{{project_name}}', name)}));
  const state = JSON.parse(outputs.find(output => output.file === 'project-state.json').content);
  Object.assign(state.environment, {platform: 'Web', engine: 'Browser-native bootstrap',
    engine_version: 'Target browser to be confirmed', language: 'JavaScript modules, HTML and CSS',
    build_command: 'npm run build', run_command: 'npm run dev', input: 'Gameplay input to be designed'});
  state.limitations = ['Runtime scaffold only; gameplay, real-game playtest, recognition and delivery pending.'];
  outputs.find(output => output.file === 'project-state.json').content = JSON.stringify(state, null, 2) + '\n';
  const entry = outputs.find(output => output.file === 'project-entry.md');
  entry.content = entry.content.replace('\n', '\n\n每次工作先按 [项目维护](maintenance/README.md) 选择操作与验证。健康检查命令为 `node maintenance/health.mjs`。\n');
  const preserved = [];
  for (const item of [{file: 'AGENTS.md', source: 'AGENTS.md'}, {file: '.gitattributes', source: 'gitattributes'},
    {file: '.gitignore', source: 'project/.gitignore'}]) {
    if (fs.lstatSync(path.join(target, item.file), {throwIfNoEntry: false})) preserved.push(item.file);
    else outputs.push({file: item.file, content: fs.readFileSync(path.join(SOURCE, 'template', item.source))});
  }
  outputs.push({file: 'maintenance/README.md', content: fs.readFileSync(path.join(SOURCE, 'template/maintenance.md'))});
  const projectFiles = ['package.json', 'package-lock.json', 'vite.config.mjs', 'src/index.html',
    'src/main.mjs', 'src/config.mjs', 'src/style.css', 'assets/README.md', 'references/README.md',
    'assets/runtime/.gitkeep', 'builds/README.md', 'archive/README.md', 'scripts/build.mjs', 'maintenance/build-support.mjs', 'tests/pipeline.test.mjs',
    'tests/build.integration.mjs', 'tests/seeded-runner.mjs', 'balance/README.md'];
  for (const file of projectFiles) {
    let content = fs.readFileSync(path.join(SOURCE, 'template/project', file), 'utf8').replace(/\r\n/g, '\n');
    if (file === 'src/config.mjs') content = content.replace('__PROJECT_NAME_JSON__', JSON.stringify(name));
    outputs.push({file, content});
  }
  const fixed = [
    {file: 'maintenance/health.mjs', source: path.join(SOURCE, 'template/health.mjs')},
    {file: 'maintenance/vendor/prototype-project.mjs', source: path.join(F2S, 'scripts/prototype-project.mjs')},
  ];
  for (const item of fixed) {
    item.content = fs.readFileSync(item.source, 'utf8').replace(/\r\n/g, '\n');
    outputs.push({file: item.file, content: item.content});
  }
  const fixedFiles = [...fixed.map(item => item.file), 'scripts/build.mjs', 'maintenance/build-support.mjs'];
  const config = {schema_version: 1, template: {id: descriptor.id, version: descriptor.version},
    project_name: name, state: 'project-state.json', runtime: {entry: 'src/index.html', offline: true},
    archive: {index: 'archive/README.md'},
    documents: {entry: 'project-entry.md', design: 'design-baseline.md', decisions: 'decisions-and-issues.md',
      verification: 'verification-and-delivery.md', maintenance: 'maintenance/README.md'},
    build: {adapter: 'vite-singlefile', entry: 'src/index.html', config: 'vite.config.mjs',
      output_root: 'builds/candidates', current: 'builds/current.json',
      notice_files: [],
      inputs: ['src', 'assets/runtime', 'package.json', 'package-lock.json', 'vite.config.mjs',
        'scripts', 'maintenance/build-support.mjs', 'maintenance/health.mjs']},
    sources: Object.fromEntries(outputs.filter(item => fixedFiles.includes(item.file)).map(item => [item.file, digest(item.content)]))};
  // The completed configuration is written last. An interrupted installation
  // remains visibly incomplete and its files are preserved for recovery.
  outputs.push({file: 'maintenance/project-config.json', content: JSON.stringify(config, null, 2) + '\n'});
  requireValue(!fs.existsSync(path.join(target, '.html-demo-init.lock')), 'Project initialization is already locked');
  checkTarget(target, outputs.map(output => output.file));
  const result = {mode: apply ? 'apply' : 'plan', project: target, template: config.template,
    files: outputs.map(output => output.file), preserved_existing: preserved,
    runtime_scaffold_created: true, implementation_created: false, real_game_validation: 'pending'};
  if (!apply) return result;
  fs.mkdirSync(target, {recursive: true});
  const lock = path.join(target, '.html-demo-init.lock');
  const token = crypto.randomUUID();
  fs.writeFileSync(lock, token, {flag: 'wx'});
  try {
    checkTarget(target, outputs.map(output => output.file));
    for (const output of outputs) {
      const destination = path.join(target, output.file);
      fs.mkdirSync(path.dirname(destination), {recursive: true});
      fs.writeFileSync(destination, output.content, {flag: 'wx'});
    }
  } catch (error) {
    throw new Error('Initialization incomplete; preserve and inspect owned partial files. ' + error.message);
  } finally {
    if (fs.readFileSync(lock, 'utf8') === token) fs.unlinkSync(lock);
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const options = {};
    for (let index = 0; index < args.length; index++) {
      const key = args[index];
      requireValue(['--project', '--name', '--apply'].includes(key) && !(key in options), 'Unknown or duplicate option');
      if (key === '--apply') options[key] = true;
      else {
        requireValue(args[index + 1] && !args[index + 1].startsWith('--'), 'Missing option value');
        options[key] = args[++index];
      }
    }
    requireValue(options['--project'] && options['--name'], '--project and --name required');
    process.stdout.write(JSON.stringify(createHtmlDemo(options['--project'], options['--name'], options['--apply']), null, 2) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 2;
  }
}
