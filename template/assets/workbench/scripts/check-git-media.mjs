import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {isMain,loadConfig} from './project.mjs';

const media = /\.(png|jpe?g|webp|gif|svg|wav|ogg|mp3|mp4|webm|zip|pck)$/i;
export const defaultPolicy = {max_file_bytes:10*1024*1024,max_batch_bytes:50*1024*1024,retained:[]};

export function evaluateMedia(rows,catalog,policy=defaultPolicy,assets='assets') {
  const current = new Set();
  for (const asset of catalog.assets || []) {
    const version = asset.atlas?.versions?.find(v=>v.id===asset.atlas.current_version);
    for (const file of version?.files || []) current.add(file.path);
  }
  const errors=[];
  for (const key of ['max_file_bytes','max_batch_bytes']) {
    if (!Number.isSafeInteger(policy[key]) || policy[key]<=0) errors.push('invalid media budget '+key);
    if (policy[key]>defaultPolicy[key] && !policy.budget_reason?.trim()) errors.push('increased media budget needs budget_reason');
  }
  const retained = policy.retained || [];
  for (const item of retained) {
    if (!item.path || !/^[a-f0-9]{64}$/.test(item.sha256 || '') || !item.reason?.trim()) errors.push('retained media needs exact path, SHA256 and reason');
  }
  const unique = [...new Map(rows.map(row=>[row.oid,row])).values()];
  const bytes=unique.reduce((sum,row)=>sum+row.bytes,0);
  if (bytes>policy.max_batch_bytes) errors.push(`media batch ${bytes} exceeds ${policy.max_batch_bytes} bytes`);
  for (const row of rows) {
    if (row.bytes>policy.max_file_bytes) errors.push(`large media ${row.path}: ${row.bytes} bytes`);
    const exception=retained.some(item=>item.path===row.path && item.sha256===row.sha256 && item.reason?.trim());
    if (row.path.startsWith(assets+'/work/') && !current.has(row.path) && !exception) {
      errors.push('process media needs current SSOT version or exact retention record: '+row.path);
    }
  }
  return {errors,files:rows.length,unique_objects:unique.length,bytes,largest:unique.sort((a,b)=>b.bytes-a.bytes).slice(0,10)};
}

export function checkGitMedia(root,{base=null}={}) {
  root=path.resolve(root);
  const git=(args,input)=>execFileSync('git',['-c','safe.directory=*','-C',root,...args],{input,maxBuffer:128*1024*1024,stdio:['pipe','pipe','pipe']});
  try { git(['rev-parse','--show-toplevel']); }
  catch(error) {
    const message=String(error.stderr || error.message);
    if (error.code==='ENOENT') return {errors:[],warnings:['Git media check skipped: Git executable unavailable'],files:0,bytes:0};
    if (message.includes('not a git repository')) return {errors:[],warnings:['Git media check skipped: project has no Git repository'],files:0,bytes:0};
    return {errors:['Git media check unavailable: '+message],warnings:[]};
  }
  try {
    const prefix=git(['rev-parse','--show-prefix']).toString().trim();
    const config=loadConfig(root);
    const assets=config.assets.directory;
    const read=(relative,fallback)=>{
      const ref=base ? 'HEAD:'+prefix+relative : ':'+prefix+relative;
      let bytes;
      try { bytes=git(['show',ref]); }
      catch(error) {
        if (fallback) return fallback;
        throw Error('commit snapshot needs '+relative);
      }
      return JSON.parse(bytes.toString());
    };
    let candidates;
    if (base) {
      // Include files introduced and deleted in intermediate commits too.
      git(['rev-parse','--verify',base+'^{commit}']);
      candidates=git(['rev-list','--objects','HEAD','^'+base]).toString().trim().split('\n').flatMap(line=>{
        const space=line.indexOf(' '),name=line.slice(space+1);
        return space>0 && name.startsWith(prefix) && media.test(name) ? [{oid:line.slice(0,space),path:name.slice(prefix.length)}] : [];
      });
    } else {
      const changed=git(['diff','--cached','--name-only','--relative','-z','--diff-filter=ACMR','--','.']).toString().split('\0').filter(name=>media.test(name));
      candidates=changed.map(name=>({path:name,oid:git(['rev-parse',':'+prefix+name]).toString().trim()}));
    }
    // A new project can live inside an existing repository before its first add.
    // With no selected media there are no transferred objects to admit; do not
    // require a catalog snapshot that has never been indexed.
    if (!candidates.length) return {errors:[],warnings:[],files:0,unique_objects:0,bytes:0,
      largest:[],scope:base?'history-range':'staged',base,catalog_checked:false};
    const catalog=read(assets+'/catalog.json');
    const policy=read(assets+'/git-media-policy.json',defaultPolicy);
    const rows=candidates.map(row=>{
      const content=git(['cat-file','blob',row.oid]);
      return {...row,bytes:content.length,sha256:crypto.createHash('sha256').update(content).digest('hex')};
    });
    return {...evaluateMedia(rows,catalog,policy,assets),warnings:[],scope:base?'history-range':'staged',base,catalog_checked:true};
  } catch(error) { return {errors:[error.message],warnings:[]}; }
}

if (isMain(import.meta.url)) {
  const at=process.argv.indexOf('--base');
  if (at>=0 && !process.argv[at+1]) throw Error('--base requires a verified commit');
  const result=checkGitMedia(process.argv[2] || '.',{base:at>=0?process.argv[at+1]:null});
  console.log(JSON.stringify(result,null,2));
  process.exitCode=result.errors.length?1:0;
}
