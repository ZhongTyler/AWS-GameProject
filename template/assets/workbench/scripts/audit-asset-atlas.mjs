import fs from 'node:fs';
import path from 'node:path';
import {loadConfig,isMain} from './project.mjs';
import {readRect2Crop} from '../adapters/godot.mjs';
import {readExternalMedia} from './external-media.mjs';
import { readAtlas, filesUnder, hash, mediaTypes } from './asset-atlas-store.mjs';

export function auditAtlas(root) {
  const view = readAtlas(root);
  const external = readExternalMedia(root, view.base);
  const raw = JSON.parse(fs.readFileSync(path.join(root, view.base, 'catalog.json')));
  const config = loadConfig(root);
  const errors = [];
  const warnings = [];
  const issues = new Map(view.assets.map(a => [a.id, []]));
  function issue(id, code, message) {
    const item = {asset_id: id, code, message};
    errors.push(item);
    if (issues.has(id)) issues.get(id).push(code);
  }
  const byId = new Map(view.assets.map(a => [a.id, a]));
  const roles = new Set(['deliverable', 'source', 'composition', 'procedural', 'demand', 'reference', 'historical', 'usage']);
  const hashes = new Map();
  const missing = [];
  function checkEvidence(id, evidence) {
    for (const item of evidence || []) {
      if (item.event_id) {
        if (!raw.atlas?.events?.some(event => event.id === item.event_id && event.asset_id === id && event.use_place === byId.get(id)?.atlas?.use_context?.place && ['create','demand'].includes(event.operation))) issue(id, 'use-evidence-missing', '需求登记事件不存在或用途已偏离');
        continue;
      }
      const file = path.resolve(root, item.path || '');
      if (!item.contains && external.isMissingPath(item.path)) continue;
      const relative = path.relative(root, file);
      if (!item.path || relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        issue(id, 'use-evidence-missing', '用途依据文件缺失或越界');
      } else if (item.contains && !fs.readFileSync(file, 'utf8').includes(item.contains)) {
        issue(id, 'use-evidence-drift', '用途绑定的实现或决定片段已变化');
      }
    }
  }
  for (const a of view.assets) {
    const metadata = a.atlas || {};
    const current = a.versions.find(v => v.id === a.current_version);
    const context = metadata.use_context;
    if (raw.atlas?.require_use_context || context) {
      if (!context || !['runtime','legacy','candidate','authoring','source','historical'].includes(context.scope) || !context.place?.trim() || !context.evidence?.length) {
        issue(a.id, 'missing-use-context', '登记缺少具体使用位置、用途归属或依据');
      } else {
        checkEvidence(a.id, context.evidence);
        if (context.scope === 'runtime' && !a.consumers.length) issue(a.id, 'runtime-use-without-consumer', '当前运行用途缺少真实消费者');
        if (['authoring','source','historical'].includes(context.scope) && ['clarify','queued','working','self-review','producer-review','revise'].includes(a.demand_stage)) issue(a.id, 'reference-in-production-queue', '制作参考、来源或历史项混入当前制作队列');
      }
    }
    if (metadata.registration_role === 'usage') {
      const parent = byId.get(metadata.usage_source);
      const usage = metadata.usage;
      if (!parent || !usage || usage.source_asset !== parent.id || !a.consumers.some(c => c.path === usage.consumer)) issue(a.id,'usage-binding','复用用途缺少主资源或实际消费者');
      else {
        const consumer = fs.readFileSync(path.join(root,usage.consumer),'utf8');
        if (usage.consumer.endsWith('.gd')) {
          const actual = readRect2Crop(consumer, usage.source_key);
          if (JSON.stringify(actual) !== JSON.stringify(usage.region)) issue(a.id,'usage-region-drift','清单裁切区域与引擎实现不一致');
        } else {
          warnings.push({code:'usage-code-adapter-unavailable',asset_id:a.id,message:'此消费者缺少裁切代码读取适配，已核对媒体/参数绑定，代码一致性待核对'});
        }
        if (current?.binding?.usage && JSON.stringify(current.binding.usage) !== JSON.stringify(usage)) issue(a.id,'usage-version-drift','审阅版本与用途裁切绑定不一致');
        const parentFiles = parent.versions.find(v=>v.id===parent.current_version)?.files || [];
        if (current?.binding?.replacement_for_usage !== a.id && !current?.files.some(f=>parentFiles.some(p=>p.sha256===f.sha256))) issue(a.id,'usage-media-drift','复用用途媒体与主资源不一致');
        if (a.demand_stage === 'clarify' || a.demand_stage === 'queued') issue(a.id,'implemented-usage-as-demand','已实现复用用途仍被列为未产出需求');
      }
    }
    if (!metadata.name || metadata.name === a.id) issue(a.id, 'unclear-name', '缺少可读名称');
    if (!metadata.requirement || metadata.requirement.length < 16) issue(a.id, 'unclear-description', '缺少明确用途与范围说明');
    if (!roles.has(metadata.registration_role)) issue(a.id, 'registration-role', '未明确登记用途或来源层级');
    for (const parent of metadata.parent_ids || []) {
      if (!byId.has(parent) || parent === a.id) issue(a.id, 'parent-reference', '来源关系不存在或指向自身');
    }
    for (const evidence of metadata.status_basis || []) if (!external.isMissingPath(evidence) && !fs.existsSync(path.join(root, evidence))) issue(a.id, 'status-evidence-missing', '采用依据文件不存在');
    const bound = current?.binding?.source;
    if (bound && !(metadata.parent_ids || []).length) issue(a.id, 'missing-source-relation', '加工版本未关联来源登记');
    if (bound && (metadata.parent_ids || []).length && !metadata.parent_ids.some(id => byId.get(id)?.source.files.some(p => a.source.files.some(f => f.sha256 === p.sha256)))) issue(a.id, 'source-binding-mismatch', '来源关系与加工输入不一致');
    if (metadata.registration_role === 'source' && !view.assets.some(child => child.atlas?.parent_ids?.includes(a.id))) issue(a.id, 'orphan-source', '来源图板没有对应组件');
    if (a.source.kind === 'procedural' && metadata.registration_role !== 'historical') {
      if (!metadata.dynamic || metadata.dynamic.length < 16 || !a.consumers.length) issue(a.id, 'unclear-procedural', '程序表现缺少触发、效果或实现入口');
    }
    for (const consumer of a.consumers) {
      if (!fs.existsSync(path.join(root, consumer.path))) issue(a.id, 'consumer-missing', '登记的消费者文件不存在');
    }
    if (a.demand_stage === 'accepted' && current?.decision !== 'adopted') {
      if (a.stage !== 'ready' || !Object.values(a.gates).every(g => g.status === 'pass') || !metadata.status_basis?.length) issue(a.id, 'unsupported-acceptance', '采用状态缺少版本审阅或原有四门与依据');
      if (a.versions.some(v => v.kind === 'release') && current?.kind !== 'release') issue(a.id, 'wrong-current-version', '已交付资源默认打开了来源或旧加工版本');
    }
    if (a.stage === 'retired' && a.demand_stage !== 'archived') issue(a.id, 'retired-state', '退役记录的制作状态矛盾');
    const extension = current?.files[0] && path.extname(current.files[0].path).toLowerCase();
    if (['.wav', '.ogg', '.mp3'].includes(extension) && a.category !== '声音') issue(a.id, 'media-category', '音频登记类型不符');
    if (['.otf', '.ttf'].includes(extension) && a.category !== '字体') issue(a.id, 'media-category', '字体登记类型不符');
    if (!['source', 'historical'].includes(metadata.registration_role)) {
      for (const f of current?.files || []) {
        if (!hashes.has(f.sha256)) hashes.set(f.sha256, new Set());
        hashes.get(f.sha256).add(a.id);
      }
    }
  }
  const done = new Set();
  function visit(id, pending = new Set()) {
    if (pending.has(id)) { issue(id, 'source-cycle', '来源关系形成循环'); return; }
    if (done.has(id)) return;
    const next = new Set(pending).add(id);
    for (const parent of byId.get(id)?.atlas?.parent_ids || []) if (byId.has(parent)) visit(parent, next);
    done.add(id);
  }
  for (const a of view.assets) visit(a.id);
  const shared = [...hashes].filter(([, ids]) => ids.size > 1).map(([sha256, ids]) => ({sha256, ids: [...ids]}));
  for (const group of shared) {
    const resources = group.ids.map(id => byId.get(id));
    const explicit = resources.every(a => a.atlas?.reuse_note && (a.atlas?.reuse_with || []).some(id => group.ids.includes(id) && id !== a.id));
    if (!explicit) for (const a of resources) issue(a.id, 'unexplained-duplicate', '同哈希跨用途复用缺少关系与说明');
  }
  const signatures = new Map();
  for (const a of view.assets) {
    if (['source', 'historical'].includes(a.atlas?.registration_role)) continue;
    const key = [a.object_id, a.category, a.atlas?.usage_key || a.purpose].join('|');
    if (signatures.has(key)) issue(a.id, 'duplicate-purpose', '同对象、同类型与同用途重复登记 ' + signatures.get(key));
    signatures.set(key, a.id);
  }
  const engine = config.engine.directory ? config.engine.directory + '/assets' : null;
  const knownHashes = new Set(view.assets.flatMap(a => a.versions.flatMap(v => v.files.map(f => f.sha256))));
  const engineMedia = (engine ? filesUnder(root, engine) : []).filter(p => mediaTypes.has(path.extname(p).toLowerCase()));
  for (const file of engineMedia) {
    if (!knownHashes.has(hash(fs.readFileSync(path.join(root, file))))) missing.push({kind:'engine-media', path:file});
  }
  for (const folder of [engine, view.base + '/releases'].filter(Boolean)) {
    for (const file of filesUnder(root, folder).filter(p => /\/(receipt|release)\.json$/.test(p))) {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, file)));
      for (const item of manifest.assets || []) if (!byId.has(item.asset_id)) missing.push({kind:'manifest-id', path:file, asset_id:item.asset_id});
    }
  }
  for (const target of raw.atlas?.audit_targets || []) {
    if (!view.assets.some(a => a.consumers.some(c => c.path === target.path))) missing.push({kind:'program-target', path:target.path});
  }
  const coverage = [];
  if (raw.atlas?.coverage_entry) {
    const entry = raw.atlas.coverage_entry;
    const profile = JSON.parse(fs.readFileSync(path.join(root, entry.path), 'utf8'));
    if (path.basename(raw.atlas.coverage_source) !== profile[entry.field]) issue('project', 'active-content-drift', '用途核对内容与当前玩家入口不一致');
  }
  for (const rule of raw.atlas?.coverage_rules || []) {
    const content = JSON.parse(fs.readFileSync(path.join(root, rule.path)));
    const entries = rule.collection.split('.').reduce((value, key) => value?.[key], content);
    if (!Array.isArray(entries)) throw Error('覆盖核对集合不存在 ' + rule.collection);
    if (rule.mapping) {
      const identities = new Set(entries.map(entry => entry.id));
      for (const id of Object.keys(rule.mapping)) if (!identities.has(id)) issue(id, 'stale-use-mapping', '用途映射仍包含已移除的内容');
      for (const entry of entries) {
        const mapped = rule.mapping[entry.id];
        if (!mapped?.asset_ids?.length || !mapped.place || !mapped.evidence?.length) {
          issue(entry.id, 'missing-use-mapping', '内容缺少具体表现或复用映射');
          continue;
        }
        if (mapped.operation && mapped.operation !== entry.operation) issue(entry.id, 'use-operation-drift', '技能原生操作与表现映射不一致');
        checkEvidence(entry.id, mapped.evidence);
        for (const id of mapped.asset_ids) {
          const registered = byId.has(id);
          coverage.push({source:rule.path, collection:rule.collection, content_id:entry.id, asset_id:id, registered, place:mapped.place});
          if (!registered) missing.push({kind:'use-coverage', path:rule.path, asset_id:id});
          else if (['source','historical','demand'].includes(byId.get(id).atlas?.registration_role)) issue(id, 'unusable-coverage-target', '真实需求指向了来源、历史或尚无产出的记录');
        }
      }
      continue;
    }
    for (const entry of entries) {
      const id = rule.prefix + entry.id + (rule.suffix || '');
      const registered = byId.has(id);
      coverage.push({source:rule.path, collection:rule.collection, content_id:entry.id, asset_id:id, registered});
      if (!registered) missing.push({kind:'content-coverage', path:rule.path, asset_id:id});
      if (registered && rule.require_usage && byId.get(id).atlas?.registration_role !== 'usage') issue(id,'missing-usage-coverage','已有消费者用途尚未对齐登记');
    }
  }
  for (const item of missing) errors.push({code:'missing-registration', ...item, message:'实际消费者或交付记录缺少登记'});
  const archiveFile = path.join(root, view.base, 'atlas-media-archive.json');
  const archived = new Set(JSON.parse(fs.readFileSync(archiveFile)).files.map(f => f.path));
  const unassigned = view.unassigned.filter(p => !archived.has(p));
  if (unassigned.length) warnings.push({code:'unassigned-media', count:unassigned.length, message:'新增媒体需核对用途或归档'});
  const isHistorical = a => ['source','historical'].includes(a.atlas?.registration_role);
  const hasOutput = a => a.has_resource;
  const primary = view.assets.filter(a=>!isHistorical(a)&&a.atlas?.registration_role!=='usage');
  const expected_views = {
    library:primary.filter(hasOutput).map(a=>a.id),
    demands:primary.filter(a=>!hasOutput(a)).map(a=>a.id),
    reviews:view.assets.filter(a=>!isHistorical(a)&&hasOutput(a)&&['self-review','producer-review','revise'].includes(a.demand_stage)&&a.versions.find(v=>v.id===a.current_version)?.decision!=='adopted').map(a=>a.id)
  };
  const references = [...new Set(view.assets.flatMap(a=>[a.spec,...Object.values(a.gates).flatMap(g=>g.evidence||[]),...a.consumers.flatMap(c=>[c.path,...(c.evidence||[])])]))];
  for (const reference of references) if (!external.isMissingPath(reference) && !fs.existsSync(path.join(root,reference))) errors.push({code:'authority-reference-missing',path:reference,message:'用途、采用或消费依据不存在'});
  return {
    result: errors.length ? 'fail' : 'pass', errors, warnings, engine_media:engineMedia.length,
    shared_current_media:shared, unassigned_media:unassigned, coverage, expected_views, references,
    rows:view.assets.map(a => ({id:a.id, name:a.name, category:a.category, stage:a.demand_stage, role:a.atlas?.registration_role, current_version:a.current_version, parents:a.atlas?.parent_ids || [], purpose:a.atlas?.requirement || a.purpose, use_context:a.atlas?.use_context, consumers:a.consumers.map(c=>c.path), issues:issues.get(a.id)}))
  };
}

export async function runCLI() {
  try {
    const report = auditAtlas(path.resolve(process.argv[2] || '.'));
    const outputIndex = process.argv.indexOf('--output');
    if (outputIndex >= 0) fs.writeFileSync(process.argv[outputIndex + 1], JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({result:report.result, rows:report.rows.length, errors:report.errors.length, warnings:report.warnings.length, engine_media:report.engine_media}));
    process.exitCode = report.errors.length ? 1 : 0;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

if (isMain(import.meta.url)) await runCLI();
