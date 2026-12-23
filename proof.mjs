import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';

export const root = fileURLToPath(new URL('.', import.meta.url));
export const archive = join(root, 'proof');
export const sources = {
  witnessgrid: 'paths.md',
  valueflow: 'values.md',
  tagcontext: 'markup.md',
};
export const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
export const sha = (data) => createHash('sha256').update(data).digest('hex');
const save = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
const bin = (pkg, name) =>
  join(root, 'node_modules', '@knolo', pkg, 'bin', name + '.mjs');

export async function capture(out, rules = join(root, 'rules')) {
  const home = mkdtempSync(join(tmpdir(), 'branchproof-'));
  const env = { HOME: home, USERPROFILE: home, PATH: process.env.PATH };
  for (const key of [
    'SystemRoot',
    'SYSTEMROOT',
    'TEMP',
    'TMP',
    'WINDIR',
    'ComSpec',
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const client = new Client({ name: 'branchproof', version: '1.0.0' });
  const run = (script, ...args) =>
    execFileSync(process.execPath, [script, ...args], {
      cwd: home,
      env,
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    });
  const cli = (...args) => run(bin('cli', 'knolo'), ...args);
  const box = (...args) =>
    run(bin('box', 'knolo-box'), ...args, '--config', join(home, 'box.json'));
  try {
    mkdirSync(out, { recursive: true });
    const staging = join(home, 'notes');
    mkdirSync(staging);
    for (const file of Object.values(sources))
      copyFileSync(join(rules, file), join(staging, file));
    const empty = join(home, 'empty');
    mkdirSync(empty);
    box(
      'init',
      '--skills',
      empty,
      '--managed-skills',
      empty,
      '--files',
      staging,
      '--agent',
      'publisher',
    );
    box('build');
    const shared = join(home, 'share');
    mkdirSync(shared);
    box('export', '--out', shared, '--license', 'Apache-2.0');
    const boxDir = join(home, '.knolo', 'box');
    const { sha256, stateRoot } = json(join(boxDir, 'pins.json')).scopes.files;
    const pack = join(out, 'files.v5');
    copyFileSync(join(shared, 'files.v5'), pack);
    assert.equal(sha(readFileSync(pack)), sha256);
    const config = join(home, 'receiver.json');
    cli(
      'mount',
      'add',
      'sha256:' + sha256,
      '--path',
      pack,
      '--policy',
      join(boxDir, 'policy.json'),
      '--config',
      config,
      '--id',
      'files',
      '--agent',
      'receiver',
      '--audit-dir',
      join(home, 'audit'),
    );
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [bin('mcp', 'knolo-mcp'), '--config', config],
        cwd: home,
        env,
      }),
    );
    const call = async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      if (result.isError) throw Error(JSON.stringify(result.content));
      return result.structuredContent;
    };
    const index = { sha256, stateRoot, queries: {} };
    for (const [id, file] of Object.entries(sources)) {
      const { hits, receipts } = await call('knolo_search', {
        query: id,
        imageIds: ['files'],
      });
      assert.equal(hits.length, 1);
      const { imageId, objectId, stateRoot: pin } = hits[0];
      assert.equal(pin, stateRoot);
      const { content } = await call('knolo_get', {
        imageId,
        objectId,
        stateRoot,
      });
      assert.equal(
        content.split('\n').slice(3).join('\n').trim(),
        readFileSync(join(staging, file), 'utf8').trim(),
      );
      const receipt = join(home, id + '.json');
      cli(
        'receipt',
        'export',
        receipts[0].receiptId,
        '--config',
        config,
        '--redact',
        '--out',
        receipt,
      );
      const verify = JSON.parse(
        cli('receipt', 'verify', receipt, '--pack', pack),
      );
      const cite = JSON.parse(cli('receipt', 'cite', receipt, '--pack', pack));
      assert.equal(verify.ok, true);
      assert.equal(verify.decision, 'allow');
      assert.equal(verify.redactedCaller, true);
      copyFileSync(receipt, join(out, id + '.json'));
      index.queries[id] = { objectId, verify, cite };
    }
    save(join(out, 'index.json'), index);
    return index;
  } finally {
    await client.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const index = await capture(resolve(process.argv[2] || 'output'));
  console.log(JSON.stringify(index, null, 2));
}

export const pin =
  '869743a6650f5ff0b8b2e6d3203ca710fb301ef2d1a2d1ace18d74c91fbf6783';

// Neither loose Markdown nor the index can override what the receipt retrieved.
export function readPolicy(dir = archive, trusted = pin) {
  const bytes = readFileSync(join(dir, 'files.v5'));
  assert.equal(sha(bytes), trusted, 'untrusted pack');
  const image = mountKnowledgeImageV5(bytes);
  const index = json(join(dir, 'index.json'));
  assert.equal(index.sha256, trusted);
  assert.equal(index.stateRoot, image.stateRoot);
  assert.equal(image.objects.length, 3);
  const rules = {};
  for (const [id, file] of Object.entries(sources)) {
    const data = readFileSync(join(dir, id + '.json'));
    const bundle = JSON.parse(data);
    const check = verifyKnoloReceiptBundleV1(bundle, bytes);
    const { receipt } = bundle;
    assert.ok(
      check.ok &&
        check.decision === 'allow' &&
        check.redactedCaller &&
        check.integrity === 'record-and-replay' &&
        check.principal === 'box:reader',
    );
    assert.equal(receipt.query, id, 'receipt for a different rule');
    const { hits, plan } = receipt.queryResult;
    assert.deepEqual(plan.textQuery.terms, [{ text: id, phrase: false }]);
    assert.equal(hits.length, 1);
    assert.deepEqual(hits, receipt.authorization.allowedHits);
    const obj = image.objects.find((o) => o.id === hits[0].objectId);
    assert.equal(obj.meta.path, 'notes/' + file);
    const row = index.queries[id];
    assert.equal(row.objectId, obj.id);
    assert.deepEqual(row.verify, check);
    assert.deepEqual(row.cite.pack, bundle.pack);
    assert.equal(row.cite.bundleSha256, 'sha256-' + sha(data));
    const text = new TextDecoder().decode(obj.bytes);
    const rule = JSON.parse(
      text.split('\n').find((line) => line.startsWith('{')),
    );
    assert.equal(rule.id, id);
    rules[id] = {
      ...rule,
      note: text.trim().split('\n').at(-1),
      receipt: check.receiptId,
    };
  }
  return rules;
}
