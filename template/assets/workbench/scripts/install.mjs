import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {inside, moduleDirectory,isMain} from './project.mjs';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const normalized = file => Buffer.from(fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n'));
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

export function installWorkbench(root, options = {}) {
  root = path.resolve(root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw Error('请指定已存在的项目目录');
  const manifest = JSON.parse(fs.readFileSync(path.join(source,'module.json'),'utf8'));
  if (manifest.schema_version !== 1 || manifest.id !== 'art-asset-workbench' || !Object.keys(manifest.files || {}).length) throw Error('模块清单无效');
  const assets = options.assets || 'assets';
  inside(root,assets);
  if (assets === moduleDirectory || assets.startsWith(moduleDirectory+'/')) throw Error('资源数据目录不能放在模块实现内部');
  if (options.engine) inside(root,options.engine);
  if (options.engine && (assets.toLowerCase() === options.engine.toLowerCase() || assets.toLowerCase().startsWith(options.engine.toLowerCase()+'/') || options.engine.toLowerCase().startsWith(assets.toLowerCase()+'/'))) throw Error('资源与工程目录重叠');
  const id = options.id || path.basename(root).toLowerCase().replace(/[^a-z0-9_-]/g,'-');
  const name = options.name || path.basename(root);
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) || !name.trim()) throw Error('请提供有效项目ID及名称');
  const plan = new Map();
  plan.set(moduleDirectory+'/module.json',{bytes:normalized(path.join(source,'module.json')),preserve:false});
  for (const [rel,expected] of Object.entries(manifest.files)) {
    const bytes = normalized(inside(source,rel));
    if (digest(bytes) !== expected) throw Error('模块文件变化，请重新核对清单 ' + rel);
    plan.set(moduleDirectory+'/'+rel,{bytes,preserve:false});
  }
  const config = {
    schema_version:1,
    project:{id,name},
    assets:{directory:assets,contract_version:1,workflow_contract:moduleDirectory+'/docs/maintenance.md',legacy_receipts:[]},
    ...(options.engine ? {engine:{directory:options.engine}} : {})
  };
  plan.set(moduleDirectory+'/project.json',{bytes:Buffer.from(JSON.stringify(config,null,2)+'\n'),preserve:false});
    for (const rel of ['catalog.json','atlas-pages.json','atlas-media-archive.json','atlas-changelog.md','git-media-policy.json','resource-plan.md','specs/asset-spec-template.md']) {
    plan.set(assets+'/'+rel,{bytes:normalized(path.join(source,'defaults',rel)),preserve:true});
  }
  const receiptPath = moduleDirectory+'/install-receipt.json';
  const receipt = {schema_version:1,module:manifest.id,version:manifest.version,files:Object.fromEntries(Object.entries(manifest.files).map(([rel,sha])=>[moduleDirectory+'/'+rel,sha]))};
  plan.set(receiptPath,{bytes:Buffer.from(JSON.stringify(receipt,null,2)+'\n'),preserve:false});
  // Resolve and inspect every destination before creating any content.
  for (const [rel,item] of plan) {
    const file = inside(root,rel);
    if (!fs.existsSync(file)) continue;
    if (!fs.statSync(file).isFile()) throw Error('目标被目录占用 ' + rel);
    if (!item.preserve && !normalized(file).equals(item.bytes)) throw Error('已有文件不同，拒绝覆盖 ' + rel);
    const collections = {'catalog.json':'assets','atlas-pages.json':'pages','atlas-media-archive.json':'files'};
    const collection = item.preserve && collections[path.basename(rel)];
    if (collection) {
      const current = JSON.parse(fs.readFileSync(file,'utf8'));
      if (current.schema_version !== 1 || !Array.isArray(current[collection])) throw Error('已有数据与工作台格式冲突 ' + rel);
    }
  }
  const created = [], directories = [];
  function makeDirectory(folder) {
    if (fs.existsSync(folder)) return;
    makeDirectory(path.dirname(folder));
    fs.mkdirSync(folder);
    directories.push(folder);
  }
  try {
    for (const [rel,item] of plan) {
      const file = inside(root,rel);
      if (fs.existsSync(file)) {
        if (!item.preserve && !normalized(file).equals(item.bytes)) throw Error('安装期间目标变化 ' + rel);
        continue;
      }
      makeDirectory(path.dirname(file));
      fs.writeFileSync(file,item.bytes,{flag:'wx'});
      created.push(rel);
    }
  } catch (error) {
    for (const rel of created.reverse()) {
      const file = inside(root,rel);
      if (fs.existsSync(file) && fs.readFileSync(file).equals(plan.get(rel).bytes)) fs.unlinkSync(file);
    }
    for (const folder of directories.reverse()) if (fs.existsSync(folder) && !fs.readdirSync(folder).length) fs.rmdirSync(folder);
    throw error;
  }
  return {module:manifest.id,version:manifest.version,project:root,created:created.length,preserved:plan.size-created.length,entry:moduleDirectory+'/open.cmd'};
}

export function runCLI() {
  const args = process.argv.slice(2);
  const options = {};
  for (let i=1;i<args.length;i+=2) {
    const key = args[i].replace(/^--/,'');
    if (!['assets','engine','id','name'].includes(key) || !args[i+1]) throw Error('未知或缺少参数 ' + args[i]);
    options[key] = args[i+1];
  }
  if (!args[0]) throw Error('用法 node scripts/install.mjs <已有项目目录> [--id ID --name 名称 --assets 资源目录 --engine 工程目录]');
  console.log(JSON.stringify(installWorkbench(args[0],options),null,2));
}

if (isMain(import.meta.url)) {
  try { runCLI(); } catch (error) { console.error(error.message);process.exitCode=1; }
}
