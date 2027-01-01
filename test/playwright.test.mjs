import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineLandingConfig, guardExternalRequests, PLAYWRIGHT_VERSION } from '../src/playwright.mjs';

test('standard config deterministic and immutable built artifact, no automatic updates',()=>{
  const conf=defineLandingConfig({artifactDir:'dist',rendererId:'pw1.66.1-linux-x64',snapshotNamespace:'production',functionalWidths:[320,768]});
  assert.equal(PLAYWRIGHT_VERSION,'1.66.1');
  assert.equal(conf.updateSnapshots,'none');
  assert.equal(conf.use.locale,'en-US');
  assert.equal(conf.use.timezoneId,'UTC');
  assert.equal(conf.use.deviceScaleFactor,1);
  assert.equal(conf.use.reducedMotion,'reduce');
  assert.equal(conf.expect.toHaveScreenshot.maxDiffPixels,0);
  assert.equal(conf.webServer.reuseExistingServer,false);
  assert.match(conf.webServer.command,/serve --dir/);
  assert.doesNotMatch(conf.webServer.command,/astro build|pnpm run build/);
  assert.equal(conf.projects.length,8);
  assert.deepEqual(conf.projects[0].use.viewport,{width:1440,height:900});
  assert.deepEqual(conf.projects[2].use.viewport,{width:390,height:844});
  assert.match(conf.projects[4].grepInvert.source,/@visual/);
  assert.match(conf.snapshotPathTemplate,/production\/\{projectName\}/);
});
test('config rejects missing renderer, unsafe namespace, redundant widths and invalid port',()=>{
  assert.throws(()=>defineLandingConfig({artifactDir:'dist'}),/rendererId/);
  assert.throws(()=>defineLandingConfig({artifactDir:'dist',rendererId:'x',snapshotNamespace:'../x'}),/namespace/);
  assert.throws(()=>defineLandingConfig({artifactDir:'dist',rendererId:'x',functionalWidths:[390]}),/Optional functional widths/);
  assert.throws(()=>defineLandingConfig({artifactDir:'dist',rendererId:'x',port:0}),/port/);
  assert.throws(()=>defineLandingConfig({artifactDir:'dist',testDir:'dist/tests',rendererId:'x'}),/outside the artifact/);
  assert.throws(()=>defineLandingConfig({artifactDir:'test-results',rendererId:'x'}),/outside the artifact/);
});
test('external request guard only continues exact loopback origin',async()=>{
  let handler;
  await guardExternalRequests({route:async(pattern,fn)=>{assert.equal(pattern,'**/*');handler=fn;}},'http://127.0.0.1:4173');
  let outcomes=[];
  for(const url of ['http://127.0.0.1:4173/','https://subscriptions.example/','http://127.0.0.1:4174/']){
    await handler({request:()=>({url:()=>url}),continue:async()=>outcomes.push('allow'),abort:async()=>outcomes.push('deny')});
  }
  assert.deepEqual(outcomes,['allow','deny','deny']);
  await assert.rejects(guardExternalRequests({},'https://example.com'),/loopback/);
});

test('single functional mode preserves internally-matrix suites without duplicate test execution',()=>{
  const conf=defineLandingConfig({artifactDir:'dist',rendererId:'x',functionalMode:'single',snapshotNamespace:'signup'});
  assert.equal(conf.projects.length,5);
  assert.ok(conf.projects.slice(0,4).every(p=>p.grep.source==='@visual'));
  assert.equal(conf.projects.at(-1).name,'functional');
  assert.equal(conf.projects.at(-1).grepInvert.source,'@visual');
  assert.throws(()=>defineLandingConfig({artifactDir:'dist',rendererId:'x',functionalMode:'single',functionalWidths:[320]}),/single does not/);
});
