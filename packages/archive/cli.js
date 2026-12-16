#!/usr/bin/env node
/**
 * The archive tools on the command line (contract 0.6).
 *
 *   node packages/archive/cli.js pack <folder> [--out <file>] [--bundled | --signed]
 *       Validate the package folder and write <id>-<version>.element (or --out). Prints the size and SHA-256.
 *       A first-party package that will be signed passes --signed.
 *   node packages/archive/cli.js verify <file> [--record <file>] [--trust <jwks.json>] [--bundled]
 *       Check an archive: its files and checksums, then the validator. With --record and --trust, the whole host check:
 *       the record's signature, the archive's hash and size, then the package with signed set.
 *   node packages/archive/cli.js sign <file> --key-env <NAME> [--out <file>]
 *       Write <file>.record.json, the release record signed with the Ed25519 private JWK held in the environment
 *       variable NAME. The key is read from the environment only and never printed.
 *   node packages/archive/cli.js keygen --public-out <file>
 *       Make an Ed25519 key pair: the public JWK goes to the file, the private JWK to standard output, which must be a
 *       pipe or a file (for example into a vault), never a terminal.
 *
 * Exit status: 0 when everything passes, 1 when a check fails, 2 when the command is wrong.
 */

import { generateKeyPairSync } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { keyIdOf, openSignedArchive, packPackage, releaseRecord, signRecord, verifyArchive } from './index.js';

// A reader that stops early (`| head`) closes the pipe; the result already printed stands.
process.stdout.on('error', (error) => { if (error.code === 'EPIPE') process.exit(process.exitCode ?? 0); else throw error; });

const args = process.argv.slice(2);
const command = args[0];
const target = args[1] && !args[1].startsWith('--') ? args[1] : undefined;
const flags = parseFlags(args.slice(target ? 2 : 1));

function parseFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i += 1) {
    const name = args[i].replace(/^--/, '');
    if (['bundled', 'signed'].includes(name)) out[name] = true;
    else if (args[i].startsWith('--') && args[i + 1] !== undefined) out[name] = args[++i];
    else usage(`Unexpected argument: ${args[i]}`);
  }
  return out;
}

function usage(message) {
  process.stderr.write(`${message}\nCommands: pack <folder>, verify <file>, sign <file> --key-env <NAME>, keygen --public-out <file>.\n`);
  process.exit(2);
}

/** Every file under a folder, paths relative to it in forward slashes. Links and other non-files are refused. */
function readFolder(root) {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(path.join(root, dir)).sort()) {
      const rel = dir ? `${dir}/${name}` : name;
      const stat = lstatSync(path.join(root, rel));
      if (stat.isDirectory()) walk(rel);
      else if (stat.isFile()) files.push({ path: rel, content: readFileSync(path.join(root, rel)) });
      else usage(`${rel} is not a plain file or folder; a package holds plain files only.`);
    }
  };
  walk('');
  return files;
}

function report(checked, label) {
  if (checked.ok) {
    process.stdout.write(`${label}: ok\n`);
    return 0;
  }
  for (const item of checked.failures) process.stdout.write(`${item.kind}${item.file ? ` ${item.file}` : ''}: ${item.message}\n`);
  process.stdout.write(`${label}: ${checked.failures.length} problem(s)\n`);
  return 1;
}

function pack() {
  if (!target) usage('pack needs a package folder.');
  const packed = packPackage(readFolder(target), { bundled: flags.bundled === true, signed: flags.signed === true });
  if (!packed.ok) return report(packed, 'pack');
  const out = flags.out ?? `${packed.manifest.id}-${packed.manifest.version}.element`;
  writeFileSync(out, packed.bytes);
  const record = releaseRecord(packed.manifest, packed.bytes);
  process.stdout.write(`Wrote ${out}: ${record.size} bytes, sha256 ${record.sha256}\n`);
  return 0;
}

function verifyCommand() {
  if (!target) usage('verify needs an archive.');
  const bytes = readFileSync(target);
  if (flags.record || flags.trust) {
    if (!flags.record || !flags.trust) usage('verify needs both --record and --trust for the signed check.');
    const trust = JSON.parse(readFileSync(flags.trust, 'utf8'));
    const keys = Array.isArray(trust) ? trust : trust.keys;
    return report(openSignedArchive(bytes, JSON.parse(readFileSync(flags.record, 'utf8')), keys), `verify ${target} (signed)`);
  }
  return report(verifyArchive(bytes, { bundled: flags.bundled === true }), `verify ${target}`);
}

function signCommand() {
  if (!target || !flags['key-env']) usage('sign needs an archive and --key-env <NAME>.');
  const text = process.env[flags['key-env']];
  if (!text) usage(`The environment variable ${flags['key-env']} is empty.`);
  const privateJwk = JSON.parse(text);
  const bytes = readFileSync(target);
  const read = verifyArchive(bytes, { signed: true });
  if (!read.ok) return report(read, `sign ${target}`);
  const signed = signRecord(releaseRecord(read.manifest, bytes), privateJwk);
  const out = flags.out ?? `${target}.record.json`;
  writeFileSync(out, `${JSON.stringify(signed, null, 2)}\n`);
  process.stdout.write(`Wrote ${out}: ${signed.record.package} ${signed.record.version}, key ${signed.keyId}\n`);
  return 0;
}

function keygen() {
  if (!flags['public-out']) usage('keygen needs --public-out <file>.');
  if (process.stdout.isTTY) usage('keygen writes the private key to standard output: send it to a pipe or a file, not the terminal.');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicJwk = publicKey.export({ format: 'jwk' });
  const keyId = keyIdOf(publicJwk);
  writeFileSync(flags['public-out'], `${JSON.stringify({ ...publicJwk, kid: keyId }, null, 2)}\n`);
  process.stdout.write(JSON.stringify({ ...privateKey.export({ format: 'jwk' }), kid: keyId }));
  process.stderr.write(`Wrote the public key to ${flags['public-out']}; key id ${keyId}.\n`);
  return 0;
}

const commands = { pack, verify: verifyCommand, sign: signCommand, keygen };
if (!commands[command]) usage(`Unknown command: ${command ?? '(none)'}`);
process.exitCode = commands[command]();
