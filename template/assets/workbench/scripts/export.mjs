import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {inside,isMain} from './project.mjs';

const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

export function exportWorkbench(destination) {
  destination=path.resolve(destination);
  if (fs.existsSync(destination)) throw Error('导出目录已存在，请使用新目录');
  inside(path.dirname(destination),path.basename(destination));
  const relative=path.relative(source,destination);
  if (!relative.startsWith('..'+path.sep) && !path.isAbsolute(relative)) throw Error('导出目录须位于模块之外');
  const bytes=fs.readFileSync(path.join(source,'module.json'));
  const manifest=JSON.parse(bytes);
  if(manifest.schema_version!==1 || manifest.id!=='art-asset-workbench' || !Object.keys(manifest.files || {}).length)throw Error('模块清单无效');
  const files=new Map([['module.json',bytes]]);
  for (const [rel,expected] of Object.entries(manifest.files)) {
    const content=Buffer.from(fs.readFileSync(inside(source,rel),'utf8').replace(/\r\n?/g,'\n'));
    if (crypto.createHash('sha256').update(content).digest('hex')!==expected) throw Error('模块文件变化，请先核对 ' + rel);
    files.set(rel,content);
  }
  fs.mkdirSync(destination);
  try {
    for (const [rel,content] of files) {
      const file=inside(destination,rel);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,content,{flag:'wx'});
    }
  } catch(error) {
    // destination was verified absent and is owned solely by this export.
    fs.rmSync(destination,{recursive:true,force:true});
    throw error;
  }
  return {module:manifest.id,version:manifest.version,directory:destination,files:files.size};
}

if (isMain(import.meta.url)) {
  try {
    if(!process.argv[2])throw Error('请指定新的导出目录');
    console.log(JSON.stringify(exportWorkbench(process.argv[2]),null,2));
  } catch(error) { console.error(error.message);process.exitCode=1; }
}
