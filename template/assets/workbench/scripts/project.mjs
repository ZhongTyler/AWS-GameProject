import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const moduleDirectory = 'assets/workbench';

export function isMain(url) {
  return !!process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(url));
}

export function inside(root, rel) {
  if (typeof rel !== 'string' || !rel || /[\\:]/.test(rel) || path.isAbsolute(rel) || rel.split('/').some(p => !p || p === '.' || p === '..')) throw Error(`unsafe path: ${rel}`);
  const base = path.resolve(root), target = path.resolve(base, rel);
  if (!target.startsWith(base + path.sep)) throw Error(`outside project: ${rel}`);
  let current = base;
  if (fs.lstatSync(base).isSymbolicLink()) throw Error(`linked root: ${base}`);
  for (const part of rel.split('/')) {
    current = path.join(current, part);
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw Error(`linked path: ${rel}`);
  }
  return target;
}

export function loadConfig(root) {
  const own = inside(root, moduleDirectory + '/project.json');
  const settings = fs.existsSync(own) ? JSON.parse(fs.readFileSync(own, 'utf8')) : {host_config:'maintenance/project-config.json'};
  const config = settings.host_config ? JSON.parse(fs.readFileSync(inside(root, settings.host_config), 'utf8')) : settings;
  if (!config.project?.id || !config.project.name || !config.assets?.directory) throw Error('工作台需要项目身份与资源目录配置');
  inside(root, config.assets.directory);
  if (config.engine?.directory) inside(root, config.engine.directory);
  for (const folder of config.access_roots || []) inside(root, folder);
  const installed = fs.existsSync(inside(root, moduleDirectory + '/index.html'));
  return {
    ...config,
    engine: config.engine || {directory:null},
    workbench: {
      directory:moduleDirectory,
      entry:installed ? moduleDirectory + '/index.html' : config.assets.directory + '/index.html',
      state_directory:moduleDirectory + '/.runtime',
      access_roots:[config.assets.directory,moduleDirectory,'docs',...(config.engine?.directory ? [config.engine.directory] : []),...(config.access_roots || [])]
    }
  };
}
