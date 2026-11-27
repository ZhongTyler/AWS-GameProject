import assert from 'node:assert/strict';
import {evaluateMedia,defaultPolicy} from './check-git-media.mjs';
import {checkGitMedia} from './check-git-media.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const file={path:'assets/work/render-1/a.png',oid:'same',bytes:100,sha256:'a'.repeat(64)};
const catalog={assets:[{atlas:{current_version:'v2',versions:[{id:'v1',files:[{path:file.path}]},{id:'v2',files:[{path:'assets/work/current.png'}]}]}}]};
assert(evaluateMedia([file],catalog).errors.length,'historical registration alone cannot admit process output');
assert.equal(evaluateMedia([{...file,path:'assets/work/current.png'}],catalog).errors.length,0);
assert.equal(evaluateMedia([file],catalog,{...defaultPolicy,retained:[{path:file.path,sha256:file.sha256,reason:'regression counterexample'}]}).errors.length,0);
assert(evaluateMedia([{...file,sha256:'b'.repeat(64)}],catalog,{...defaultPolicy,retained:[{path:file.path,sha256:file.sha256,reason:'counterexample'}]}).errors.length);
assert(evaluateMedia([{...file,path:'assets/sources/a.png',bytes:11*1024*1024}],catalog).errors.some(e=>e.startsWith('large media')));
assert(evaluateMedia(Array.from({length:6},(_,i)=>({...file,path:'assets/sources/'+i+'.png',oid:String(i),bytes:10*1024*1024})),catalog).errors.some(e=>e.startsWith('media batch')));
assert.equal(evaluateMedia([{...file,path:'assets/sources/a.png'},{...file,path:'assets/releases/a.png'}],catalog).bytes,100);
assert(evaluateMedia([],catalog,{...defaultPolicy,max_batch_bytes:100*1024*1024}).errors.length);
assert.equal(evaluateMedia([],catalog,{...defaultPolicy,max_batch_bytes:100*1024*1024,budget_reason:'current accepted atlas'}).errors.length,0);
console.log('PASS 9 Git media policy regression cases');

const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-git-media-'));
const git=args=>execFileSync('git',['-c','safe.directory=*','-C',temporary,...args],{encoding:'utf8',stdio:['pipe','pipe','pipe']});
try {
  fs.mkdirSync(path.join(temporary,'assets/workbench'),{recursive:true});
  fs.mkdirSync(path.join(temporary,'assets/work/render-1'),{recursive:true});
  fs.writeFileSync(path.join(temporary,'assets/workbench/project.json'),JSON.stringify({project:{id:'test',name:'test'},assets:{directory:'assets'}}));
  fs.writeFileSync(path.join(temporary,'assets/catalog.json'),JSON.stringify({assets:[]}));
  fs.writeFileSync(path.join(temporary,'assets/git-media-policy.json'),JSON.stringify({...defaultPolicy,max_file_bytes:50,max_batch_bytes:50}));
  git(['init']);git(['add','.']);git(['-c','user.name=Test','-c','user.email=test@example.invalid','commit','-m','baseline']);
  const base=git(['rev-parse','HEAD']).trim();
  fs.writeFileSync(path.join(temporary,file.path),Buffer.alloc(100));git(['add',file.path]);
  const newCatalog={assets:[{atlas:{current_version:'v1',versions:[{id:'v1',files:[{path:file.path}]}]}}]};
  fs.writeFileSync(path.join(temporary,'assets/catalog.json'),JSON.stringify(newCatalog));
  assert(checkGitMedia(temporary).errors.some(e=>e.startsWith('process media')),'unstaged catalog cannot admit indexed file');
  git(['add','assets/catalog.json']);
  assert(!checkGitMedia(temporary).errors.some(e=>e.startsWith('process media')),'staged matching catalog admits current file');
  assert(checkGitMedia(temporary).errors.some(e=>e.startsWith('large media')));
  git(['-c','user.name=Test','-c','user.email=test@example.invalid','commit','-m','media']);
  git(['rm',file.path]);git(['-c','user.name=Test','-c','user.email=test@example.invalid','commit','-m','remove']);
  const range=checkGitMedia(temporary,{base});
  assert.equal(range.files,1,'range retains intermediate deleted media');
  assert(range.errors.some(e=>e.startsWith('large media')));
  console.log('PASS 5 isolated Git snapshot/history assertions');
} finally {
  if(path.dirname(temporary)!==os.tmpdir() || !path.basename(temporary).startsWith('atlas-git-media-')) throw Error('unsafe fixture cleanup');
  fs.rmSync(temporary,{recursive:true,force:true});
}
