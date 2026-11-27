import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {loadConfig,inside,isMain} from './project.mjs';
import {checkAtlas} from './asset-atlas-store.mjs';
import {auditAtlas} from './audit-asset-atlas.mjs';
import {checkAssets} from './check-assets.mjs';
import {checkGitMedia} from './check-git-media.mjs';

export function checkWorkbench(root) {
  try {
    const config = loadConfig(root);
    const packageErrors = [];
    const manifest = JSON.parse(fs.readFileSync(inside(root,config.workbench.directory+'/module.json'),'utf8'));
    if (manifest.schema_version !== 1 || manifest.id !== 'art-asset-workbench' || !Object.keys(manifest.files || {}).length) throw Error('工作台模块清单无效');
    for (const [rel,expected] of Object.entries(manifest.files || {})) {
      const file = inside(root,config.workbench.directory+'/'+rel);
      const actual = fs.existsSync(file) && crypto.createHash('sha256').update(fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n')).digest('hex');
      if (actual !== expected) packageErrors.push('工作台模块文件缺失或变化 ' + rel);
      if (actual && rel.endsWith('README.md')) {
        const content=fs.readFileSync(file,'utf8');
        for(const match of content.matchAll(/\]\(([^)]+)\)/g)) {
          const target=match[1].split('#')[0];
          if(!target || /^[a-z][a-z0-9+.-]*:/i.test(target))continue;
          if(!fs.existsSync(path.resolve(path.dirname(file),target)))packageErrors.push('工作台说明链接缺失 '+rel+' -> '+target);
        }
      }
    }
    const model = checkAtlas(root);
    const audit = auditAtlas(root);
    const assets = checkAssets(root, config);
    const media = checkGitMedia(root);
    const external = model.external_media || {missing_files:[]};
    if (external.missing_files.length) assets.warnings.push('外置历史媒体 ' + external.missing_files.length + ' 项未恢复，本次未核验这些历史原图字节；恢复入口 ' + external.recovery);
    return {
      result:packageErrors.length || model.errors.length || audit.errors.length || assets.errors.length || media.errors.length ? 'fail' : 'pass',
      errors:[...packageErrors,...model.errors,...audit.errors.map(e => `${e.code}: ${e.asset_id || e.path || 'project'} ${e.message}`),...assets.errors,...media.errors],
      warnings:[...audit.warnings.map(w => `${w.code}: ${w.count || ''} ${w.message}`),...assets.warnings,...media.warnings],
      counts:{...assets.counts,versions:model.versions,engine_media:audit.engine_media},
      coverage:{registration:true,usage:true,engine_installation:!!config.engine.directory,historical_media:external.missing_files.length ? 'not-restored' : 'available'}
    };
  } catch (error) {
    return {result:'fail',errors:[error.message],warnings:[]};
  }
}

export function runCLI() {
  const result = checkWorkbench(path.resolve(process.argv[2] || '.'));
  console.log(JSON.stringify(result,null,2));
  process.exitCode = result.errors.length ? 1 : 0;
}

if (isMain(import.meta.url)) runCLI();
