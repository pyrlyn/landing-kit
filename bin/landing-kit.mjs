#!/usr/bin/env node
import { writeManifest, verifyManifest, listenArtifact } from '../src/index.mjs';

function argumentsFor(args, required) {
  if (args.length % 2) throw new Error('Expected --name value options');
  const values = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--') || !required.includes(key) || values[key] !== undefined || !args[i+1]) throw new Error('Unexpected option: ' + args[i]);
    values[key] = args[i+1];
  }
  for (const key of required) if (values[key] === undefined) throw new Error('Missing --' + key);
  return values;
}
const usage = `Usage:
  landing-kit serve --dir <built-directory> --port <1-65535>
  landing-kit manifest --dir <built-directory> --out <outside-artifact.json> --commit <40-hex-sha>
  landing-kit verify --dir <built-directory> --manifest <outside-artifact.json> --commit <40-hex-sha>`;
try {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'serve') {
    const { dir, port } = argumentsFor(args, ['dir','port']);
    if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) throw new Error('Invalid port');
    const server = await listenArtifact(dir, Number(port));
    console.log('Static artifact ready: http://127.0.0.1:' + server.address().port);
  } else if (command === 'manifest') {
    const {dir,out,commit} = argumentsFor(args,['dir','out','commit']);
    const proof = await writeManifest(dir,out,commit);
    console.log(`Manifest: ${proof.fileCount} files, ${proof.totalBytes} bytes, commit ${proof.commit}`);
  } else if (command === 'verify') {
    const {dir,manifest,commit} = argumentsFor(args,['dir','manifest','commit']);
    const proof = await verifyManifest(dir,manifest,commit);
    console.log(`Verified: ${proof.fileCount} files, ${proof.totalBytes} bytes, commit ${proof.commit}`);
  } else if (command === '--help' && args.length === 0) console.log(usage);
  else throw new Error(usage);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
