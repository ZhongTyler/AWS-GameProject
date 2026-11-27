import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {auditAtlas} from './audit-asset-atlas.mjs';
import {hash,changeAtlas,readAtlas} from './asset-atlas-store.mjs';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-registration-'));
const asset = {
  id:'test.icon',object_id:'test',purpose:'action-icon',owner:'fixture',priority:'P1',stage:'acquired',spec:'assets/spec.md',
  source:{kind:'generated',version:'v1',files:[]},consumers:[],references:[],desired_release:null,
  gates:Object.fromEntries(['concept','purpose','technical','rights'].map(k=>[k,{status:'pending',evidence:[]}])),
  atlas:{name:'行动图标',category:'图标',registration_role:'deliverable',requirement:'用于测试操作按钮的行动图标，核对完整轮廓与实际使用尺寸。',usage_key:'primary',current_version:'v1',versions:[]}
};
let checks = 0;
function write(assets, extra = {}) {
  fs.writeFileSync(path.join(root,'assets/catalog.json'), JSON.stringify({schema_version:1,assets,atlas:{schema_version:1,reviews:[],events:[],scenes:[],...extra}}));
}
function expect(code) {
  assert(auditAtlas(root).errors.some(e=>e.code===code), code);
  checks++;
}
try {
  for (const dir of ['assets','Game/assets','maintenance']) fs.mkdirSync(path.join(root,dir),{recursive:true});
  fs.writeFileSync(path.join(root,'maintenance/project-config.json'),JSON.stringify({project:{id:'fixture',name:'测试'},assets:{directory:'assets'},engine:{directory:'Game'}}));
  fs.writeFileSync(path.join(root,'assets/atlas-pages.json'),JSON.stringify({schema_version:1,pages:[]}));
  fs.writeFileSync(path.join(root,'assets/atlas-media-archive.json'),JSON.stringify({schema_version:1,files:[]}));
  fs.writeFileSync(path.join(root,'assets/spec.md'),'# 测试用途');
  fs.writeFileSync(path.join(root,'assets/icon.png'),'fixture image bytes');
  const media={path:'assets/icon.png',sha256:hash(Buffer.from('fixture image bytes'))};
  asset.source.files=[media];asset.atlas.versions=[{id:'v1',kind:'candidate',label:'候选',files:[media]}];
  write([asset]);assert.equal(auditAtlas(root).result,'pass');checks++;
  const missingName=structuredClone(asset);missingName.atlas.name=missingName.id;write([missingName]);expect('unclear-name');
  const duplicate=structuredClone(asset);duplicate.id='test.second';duplicate.atlas.usage_key='secondary';
  write([asset,duplicate]);expect('unexplained-duplicate');
  const original=structuredClone(asset);original.atlas.reuse_with=[duplicate.id];original.atlas.reuse_note='两个明确不同的按钮用途复用相同图片';duplicate.atlas.reuse_with=[original.id];duplicate.atlas.reuse_note=original.atlas.reuse_note;
  write([original,duplicate]);assert.equal(auditAtlas(root).result,'pass');checks++;
  duplicate.atlas.usage_key='primary';write([original,duplicate]);expect('duplicate-purpose');
  const source=structuredClone(asset);source.atlas.registration_role='source';write([source]);expect('orphan-source');
  const child=structuredClone(asset);child.atlas.parent_ids=['missing'];write([child]);expect('parent-reference');
  child.atlas.parent_ids=[child.id];write([child]);expect('source-cycle');
  child.atlas.parent_ids=[];child.atlas.versions[0].binding={source:'sheet'};write([child]);expect('missing-source-relation');
  const procedural=structuredClone(asset);procedural.source={kind:'procedural',version:'working-tree',files:[]};procedural.atlas.versions=[];procedural.atlas.registration_role='procedural';write([procedural]);expect('unclear-procedural');
  const accepted=structuredClone(asset);accepted.stage='ready';write([accepted]);expect('unsupported-acceptance');
  write([asset],{audit_targets:[{path:'Game/feedback.gd'}]});expect('missing-registration');
  fs.writeFileSync(path.join(root,'Game/content.json'),JSON.stringify({skills:[{id:'new'}]}));
  write([asset],{coverage_rules:[{path:'Game/content.json',collection:'skills',prefix:'fx.skill.'}]});expect('missing-registration');
  write([asset]);fs.writeFileSync(path.join(root,'Game/assets/orphan.png'),'unregistered engine bytes');expect('missing-registration');fs.unlinkSync(path.join(root,'Game/assets/orphan.png'));
  const audio=structuredClone(asset);fs.writeFileSync(path.join(root,'assets/sound.wav'),'audio');audio.source.files=[{path:'assets/sound.wav',sha256:hash(Buffer.from('audio'))}];audio.atlas.versions[0].files=audio.source.files;write([audio]);expect('media-category');
  write([asset]);const before=fs.readFileSync(path.join(root,'assets/catalog.json'));
  fs.writeFileSync(path.join(root,'Game/portrait.gd'),'var crops={"test.icon":Rect2(0,0,4,4)}');
  const usage=structuredClone(asset);usage.id='test.portrait';usage.atlas.usage_key='portrait';usage.atlas.registration_role='usage';usage.atlas.usage_source=asset.id;usage.atlas.usage={source_asset:asset.id,source_key:asset.id,consumer:'Game/portrait.gd',region:[0,0,4,4]};usage.consumers=[{path:'Game/portrait.gd'}];
  const parent=structuredClone(asset);parent.atlas.reuse_with=[usage.id];parent.atlas.reuse_note='棋子与头像共享原图，头像使用确定的裁切区域';usage.atlas.reuse_with=[parent.id];usage.atlas.reuse_note=parent.atlas.reuse_note;
  write([parent,usage]);assert.equal(auditAtlas(root).result,'pass');checks++;
  fs.writeFileSync(path.join(root,'Game/portrait.js'),'const crop=[0,0,4,4]');
  const genericUsage=structuredClone(usage);genericUsage.atlas.usage.consumer='Game/portrait.js';genericUsage.consumers=[{path:'Game/portrait.js'}];
  write([parent,genericUsage]);assert.equal(auditAtlas(root).result,'pass');assert(auditAtlas(root).warnings.some(w=>w.code==='usage-code-adapter-unavailable'));checks++;
  usage.atlas.usage.region=[1,0,4,4];write([parent,usage]);expect('usage-region-drift');
  usage.atlas.usage.region=[0,0,4,4];usage.atlas.versions[0].binding={usage:{...usage.atlas.usage,region:[1,1,2,2]}};write([parent,usage]);expect('usage-version-drift');delete usage.atlas.versions[0].binding;
  usage.atlas.usage.region=[0,0,4,4];usage.atlas.demand_stage='clarify';write([parent,usage]);expect('implemented-usage-as-demand');
  fs.writeFileSync(path.join(root,'Game/heroes.json'),JSON.stringify({heroes:[{id:'icon'}]}));
  write([parent],{coverage_rules:[{path:'Game/heroes.json',collection:'heroes',prefix:'test.',require_usage:true}]});expect('missing-usage-coverage');
  write([asset]);
  write([asset],{require_use_context:true});expect('missing-use-context');
  const contextual=structuredClone(asset);
  contextual.atlas.use_context={scope:'candidate',place:'测试页面的操作按钮',evidence:[{path:'assets/spec.md',contains:'测试用途'}]};
  write([contextual]);assert.equal(auditAtlas(root).result,'pass');checks++;
  contextual.atlas.use_context.evidence[0].contains='已删除的决定';write([contextual]);expect('use-evidence-drift');
  contextual.atlas.use_context.evidence=[{event_id:'missing'}];write([contextual]);expect('use-evidence-missing');
  contextual.atlas.use_context.evidence=[{path:'assets/spec.md'}];contextual.atlas.use_context.scope='runtime';write([contextual]);expect('runtime-use-without-consumer');
  contextual.atlas.use_context.scope='authoring';contextual.atlas.demand_stage='producer-review';write([contextual]);expect('reference-in-production-queue');
  const rule={path:'Game/content.json',collection:'skills',mapping:{new:{asset_ids:[asset.id],place:'真实技能反馈复用行动图标',evidence:[{path:'assets/spec.md'}]}}};
  write([asset],{coverage_rules:[rule]});assert.equal(auditAtlas(root).result,'pass');checks++;
  rule.mapping.new.operation='changed';write([asset],{coverage_rules:[rule]});expect('use-operation-drift');delete rule.mapping.new.operation;
  rule.mapping.old=rule.mapping.new;write([asset],{coverage_rules:[rule]});expect('stale-use-mapping');delete rule.mapping.old;
  delete rule.mapping.new;write([asset],{coverage_rules:[rule]});expect('missing-use-mapping');
  rule.mapping.new={asset_ids:[asset.id],place:'测试复用',evidence:[{path:'assets/spec.md'}]};
  const retired=structuredClone(asset);retired.atlas.registration_role='historical';write([retired],{coverage_rules:[rule]});expect('unusable-coverage-target');
  fs.writeFileSync(path.join(root,'Game/release.json'),JSON.stringify({content_file:'next.json'}));
  write([asset],{coverage_source:'Game/content.json',coverage_entry:{path:'Game/release.json',field:'content_file'}});expect('active-content-drift');
  write([asset]);
  changeAtlas(root,readAtlas(root).revision,{operation:'create',asset_id:'new.need',object_id:'new',name:'新需求',category:'图标',demand_stage:'queued',priority:'P1',requirement:'用于测试需求来源事件的明确资源说明',use_place:'新页面的确认按钮'});
  const created=readAtlas(root).assets.find(a=>a.id==='new.need');
  assert.equal(created.atlas.use_context.place,'新页面的确认按钮');
  assert(!auditAtlas(root).errors.some(e=>e.asset_id===created.id&&e.code==='use-evidence-missing'));checks++;
  const future=structuredClone(procedural);future.stage='ready';future.atlas.registration_role='demand';future.atlas.demand_stage='clarify';future.atlas.dynamic='方案阶段确认表现范围，已有程序入口保留为参考';future.consumers=[{path:'Game/feedback.gd',kind:'procedural-runtime'}];write([future]);
  assert.equal(readAtlas(root).assets[0].has_resource,false);assert(auditAtlas(root).expected_views.demands.includes(future.id));checks++;
  future.atlas.registration_role='procedural';write([future]);assert.equal(readAtlas(root).assets[0].has_resource,false);checks++;future.atlas.demand_stage='working';write([future]);assert.equal(readAtlas(root).assets[0].has_resource,true);checks++;
  const historical=structuredClone(asset);historical.atlas.registration_role='historical';historical.atlas.demand_stage='archived';write([historical]);
  const oldView=readAtlas(root),oldVersion=oldView.assets[0].versions[0];
  const archivedCatalog=JSON.parse(fs.readFileSync(path.join(root,'assets/catalog.json'),'utf8'));
  archivedCatalog.atlas.reviews=[{asset_id:historical.id,version_id:oldVersion.id,version_key:oldVersion.key,decision:'revise',note:'保留历史返修意见'}];
  fs.writeFileSync(path.join(root,'assets/catalog.json'),JSON.stringify(archivedCatalog));
  assert.equal(readAtlas(root).assets[0].demand_stage,'archived');assert(!auditAtlas(root).expected_views.reviews.includes(historical.id));checks++;
  write([asset]);
  assert.throws(()=>changeAtlas(root,readAtlas(root).revision,{operation:'curate',patches:[{asset_id:asset.id,atlas:{gates:{}}}]}),/越界/);
  assert.equal(hash(fs.readFileSync(path.join(root,'assets/catalog.json'))),hash(before));checks++;
  console.log(JSON.stringify({result:'pass',checks}));
} finally {
  // Only the verified temporary fixture created above is removed.
  const target=path.resolve(root);
  if (!target.startsWith(path.resolve(os.tmpdir())+path.sep) || !path.basename(target).startsWith('atlas-registration-')) throw Error('临时夹具路径越界');
  fs.rmSync(target,{recursive:true,force:true});
}
