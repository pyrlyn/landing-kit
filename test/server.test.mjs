import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listenArtifact } from '../src/server.mjs';

async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'landing-server-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'docs'));
  await writeFile(join(root,'index.html'),'home');
  await writeFile(join(root,'docs','index.html'),'docs');
  await writeFile(join(root,'404.html'),'missing');
  await writeFile(join(root,'_headers'),'/*\n  Content-Security-Policy: default-src \'self\'\n/docs/*\n  X-Test: docs\n');
  const server=await listenArtifact(root,0);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const port=server.address().port;
  return {root,port,base:'http://127.0.0.1:'+port};
}

function raw(port,path,{method='GET',host='127.0.0.1:'+port}={}) {
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port,path,method,headers:{host}},res=>{
      const chunks=[];
      res.on('data',v=>chunks.push(v));
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text:Buffer.concat(chunks).toString()}));
    });
    req.on('error',reject); req.end();
  });
}
test('static routes, directory index, real 404, CSP, head and no directory listing',async t=>{
  const {port,base}=await fixture(t);
  const home=await fetch(base+'/');
  assert.equal(home.status,200);
  assert.equal(await home.text(),'home');
  assert.equal(home.headers.get('content-security-policy'),"default-src 'self'");
  const docs=await fetch(base+'/docs/');
  assert.equal(docs.status,200);
  assert.equal(await docs.text(),'docs');
  assert.equal(docs.headers.get('x-test'),'docs');
  const missing=await fetch(base+'/ghost');
  assert.equal(missing.status,404);
  assert.equal(await missing.text(),'missing');
  const head=await raw(port,'/',{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(head.text,'');
  assert.equal(head.headers['content-length'],'4');
  assert.equal((await raw(port,'/_headers')).status,404);
});
test('server rejects traversal, unsafe encoded path, external host and writes',async t=>{
  const {port,root}=await fixture(t);
  for(const path of ['/../secret','/%2e%2e/secret','/docs/%2e%2e/index.html','/%5csecret','//secret','/%00','/%zz']) {
    assert.equal((await raw(port,path)).status,400,path);
  }
  await symlink(join(root,'index.html'),join(root,'alias'));
  assert.equal((await raw(port,'/alias')).status,403);
  assert.equal((await raw(port,'/',{host:'outside.example'})).status,403);
  assert.equal((await raw(port,'/',{method:'POST'})).status,405);
});
