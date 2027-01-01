import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArtifactServer, listenArtifact } from '../src/server.mjs';

async function artifact(t, headers = "/*\n  Content-Security-Policy: default-src 'self'\n/docs/*\n  X-Test: docs\n") {
  const root=await mkdtemp(join(tmpdir(),'landing-server-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'docs'));
  await writeFile(join(root,'index.html'),'home');
  await writeFile(join(root,'docs','index.html'),'docs');
  await writeFile(join(root,'404.html'),'missing');
  await mkdir(join(root,'_assets'));
  await writeFile(join(root,'_assets','logo.svg'),'<svg/>');
  await writeFile(join(root,'logo.svg'),'<svg/>');
  await writeFile(join(root,'_headers'),headers);
  return root;
}

async function fixture(t, headers) {
  const root=await artifact(t, headers);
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

test('local header removals are ordered and provider preview headers do not leak to loopback',async t=>{
  const {port}=await fixture(t,`/*
  Content-Security-Policy: default-src 'self'
  Cache-Control: no-cache
/*.svg
  ! cache-control
  Cache-Control: public, max-age=86400
/docs/*
  ! Cache-Control
/_assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
https://:version.:subdomain.workers.dev/*
  X-Robots-Tag: noindex
/docs/*
  X-Test: after-preview
`);
  for (const [path, cache] of [
    ['/', 'no-cache'],
    ['/docs/', undefined],
    ['/logo.svg','public, max-age=86400'],
    ['/_assets/logo.svg','public, max-age=31536000, immutable'],
  ]) {
    for (const method of ['GET','HEAD']) {
      const response=await raw(port,path,{method});
      assert.equal(response.status,200);
      assert.equal(response.headers['cache-control'],cache,path);
      assert.equal(response.headers['content-security-policy'],"default-src 'self'",path);
      assert.equal(response.headers['x-robots-tag'],undefined,path);
      assert.equal(response.headers['x-test'],path==='/docs/'?'after-preview':undefined,path);
      assert.ok(response.headers['content-length'],path);
    }
  }
  const localhost=await raw(port,'/',{host:'localhost:'+port});
  assert.equal(localhost.status,200);
  assert.equal(localhost.headers['x-robots-tag'],undefined);
  const outside=await raw(port,'/',{host:'abc.preview.workers.dev'});
  assert.equal(outside.status,403);
  const defaults=await fixture(t,'/*\n  ! Cache-Control\n');
  assert.equal((await raw(defaults.port,'/')).headers['cache-control'],undefined);
});

test('local header syntax rejects unsafe or malformed operations before opening a port',async t=>{
  for (const headers of [
    '  ! Cache-Control\n',
    '/*\n  !Cache-Control\n',
    '/*\n  !Cache-Control: no-cache\n',
    '/*\n  ! Bad Header\n',
    '/*\n  ! Cache-Control: no-cache\n',
    '/*\n  ! Content-Length\n',
    '/*\n  ! transfer-encoding\n',
    '/*\n  ! Connection\n',
    '/*\n  Content-Length: 0\n',
    '/*\n  X-Test: bad\x01value\n',
    'https://example.test/*\n  X-Robots-Tag: noindex\n',
    'https://:version.:subdomain.workers.dev/other*\n  X-Robots-Tag: noindex\n',
    'http://:version.:subdomain.workers.dev/*\n  X-Robots-Tag: noindex\n',
    'https://:version.:subdomain.workers.dev/*\n  ! Content-Length\n',
    'https://:version.:subdomain.workers.dev/*\n  X-Robots-Tag: bad\x01value\n',
  ]) {
    const root=await artifact(t,headers);
    await assert.rejects(createArtifactServer(root),/Unsupported local _headers/,headers);
  }
});
