import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createManifest, writeManifest, verifyManifest, safeAssetPath } from '../src/artifact.mjs';

const commit = 'a'.repeat(40);
const wrong = 'b'.repeat(40);
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'landing-kit-test-'));
  t.after(() => rm(root, {recursive:true,force:true}));
  const dir = join(root,'dist');
  await mkdir(dir);
  await mkdir(join(dir,'assets'));
  await writeFile(join(dir,'index.html'),'hello');
  await writeFile(join(dir,'assets','a.css'),'a{}');
  await writeFile(join(dir,'_headers'),'/*\n  X-Test: true\n');
  return {root,dir,receipt:join(root,'proof.json')};
}

test('manifest is sorted, deterministic and complete including platform-control files', async t => {
  const {dir,receipt} = await fixture(t);
  const m = await writeManifest(dir,receipt,commit);
  assert.equal(m.commit,commit);
  assert.deepEqual(m.files.map(f=>f.path),['_headers','assets/a.css','index.html']);
  assert.equal(m.files[2].sha256,createHash('sha256').update('hello').digest('hex'));
  assert.deepEqual(m,await createManifest(dir,commit));
  assert.deepEqual(m,await verifyManifest(dir,receipt,commit));
  assert.deepEqual(m,JSON.parse(await readFile(receipt,'utf8')));
});

test('verify rejects changed bytes even when length is unchanged', async t => {
  const {dir,receipt} = await fixture(t);
  await writeManifest(dir,receipt,commit);
  await writeFile(join(dir,'index.html'),'jello');
  await assert.rejects(verifyManifest(dir,receipt,commit),/Changed artifact/);
});
test('verify rejects missing file', async t => {
  const {dir,receipt} = await fixture(t);
  await writeManifest(dir,receipt,commit);
  await unlink(join(dir,'assets','a.css'));
  await assert.rejects(verifyManifest(dir,receipt,commit),/Missing artifact/);
});
test('verify rejects extra file', async t => {
  const {dir,receipt} = await fixture(t);
  await writeManifest(dir,receipt,commit);
  await writeFile(join(dir,'extra.txt'),'x');
  await assert.rejects(verifyManifest(dir,receipt,commit),/Extra artifact/);
});
test('verify rejects wrong commit and malformed full commit', async t => {
  const {dir,receipt} = await fixture(t);
  await writeManifest(dir,receipt,commit);
  await assert.rejects(verifyManifest(dir,receipt,wrong),/commit differs/);
  await assert.rejects(createManifest(dir,'main'),/full lowercase/);
});
test('rejects traversal and tampered manifest duplicates', async t => {
  const {dir,receipt} = await fixture(t);
  for (const value of ['../secret','a/../b','./a','/root','a\\b','a//b','a/','a\0b']) assert.throws(()=>safeAssetPath(value),/Invalid asset/);
  const proof=await writeManifest(dir,receipt,commit);
  proof.files[0].path='../unsafe';
  await writeFile(receipt,JSON.stringify(proof));
  await assert.rejects(verifyManifest(dir,receipt,commit),/Invalid asset/);
  const dupe=await writeManifest(dir,receipt,commit);
  dupe.files.push(dupe.files[2]);
  dupe.fileCount++;
  dupe.totalBytes+=dupe.files[2].size;
  await writeFile(receipt,JSON.stringify(dupe));
  await assert.rejects(verifyManifest(dir,receipt,commit),/unordered/);
});
test('rejects symlinks inside artifact and at root', async t => {
  const {dir,root} = await fixture(t);
  await symlink(join(dir,'index.html'),join(dir,'alias'));
  await assert.rejects(createManifest(dir,commit),/Symlink/);
  const linked=join(root,'link');
  await symlink(dir,linked);
  await assert.rejects(createManifest(linked,commit),/real directory/);
});
test('rejects a manifest inside the artifact, even via a symlinked parent', async t => {
  const {dir,root} = await fixture(t);
  await assert.rejects(writeManifest(dir,join(dir,'proof.json'),commit),/outside/);
  const alias=join(root,'output-alias');
  await symlink(join(dir,'assets'),alias);
  await assert.rejects(writeManifest(dir,join(alias,'proof.json'),commit),/outside/);
});
test('rejects a manifest path that is itself a symlink', async t => {
  const {dir,root,receipt} = await fixture(t);
  await writeFile(join(root,'other.json'),'private');
  await symlink(join(root,'other.json'),receipt);
  await assert.rejects(writeManifest(dir,receipt,commit),/regular file/);
  assert.equal(await readFile(join(root,'other.json'),'utf8'),'private');
});
test('CLI manifest and verify produce actual receipt and fail changed artifact', async t => {
  const {dir,receipt}=await fixture(t);
  const cli=new URL('../bin/landing-kit.mjs',import.meta.url);
  const file=decodeURIComponent(cli.pathname);
  const args=['--dir',dir,'--commit',commit];
  assert.match(execFileSync(process.execPath,[file,'manifest',...args,'--out',receipt],{encoding:'utf8'}),/Manifest: 3 files/);
  assert.match(execFileSync(process.execPath,[file,'verify',...args,'--manifest',receipt],{encoding:'utf8'}),/Verified: 3 files/);
  await writeFile(join(dir,'index.html'),'changed');
  const failed=spawnSync(process.execPath,[file,'verify',...args,'--manifest',receipt],{encoding:'utf8'});
  assert.equal(failed.status,1);
  assert.match(failed.stderr,/Changed artifact/);
});
