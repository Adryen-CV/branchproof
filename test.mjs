import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  cpSync,
  rmSync,
} from 'node:fs';
import { inspect, audit } from './engine.mjs';
import { readPolicy, root, archive, pin, capture, json } from './proof.mjs';

const rules = readPolicy();
const compare = (a, b, x = 'en', y = 'es') =>
  inspect(a, b, x, y, rules).findings;
const data = (lang) => json(join(root, 'fixtures', lang + '.json'));
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'test-branchproof-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

test('same placeholder names, different runtime values', () => {
  const [bad] = compare(data('en').inbox, data('es').inbox);
  assert.deepEqual(bad.input, { n: 2 });
  assert.deepEqual(bad.missing, [['argument', 'who']]);
  assert.equal(bad.receipt, rules.valueflow.receipt);
});
test('a link can lose its value even if all tags survive', () => {
  const [bad] = compare(data('en').order, data('es').order);
  assert.equal(bad.severity, 'review');
  assert.deepEqual(bad.missing, [['scope', 'argument', 'id', 'in', 'link']]);
});
test('literal pound is distinct from a substitution', () => {
  assert.deepEqual(compare(data('en').count, data('es').count)[0].missing, [
    ['pound', 'n', 0],
  ]);
});
test('number of occurrences and roles matter, order does not', () => {
  assert.deepEqual(compare('{a} {b}', '{b} {a}'), []);
  assert.deepEqual(compare('{a} {a}', '{a}')[0].missing, [['argument', 'a']]);
  assert.deepEqual(compare('{a, date}', '{a, time}')[0].extra, [['time', 'a']]);
});
test('same input reaches different categories in English and Polish', () => {
  const a = '{n,plural,one{{user}} other{{user}}}';
  const b = '{n,plural,one{{user}} few{brak} many{{user}} other{{user}}}';
  const [bad] = compare(a, b, 'en', 'pl');
  assert.deepEqual(bad.input, { n: 2 });
  assert.deepEqual(bad.sourcePath, ['n → other']);
  assert.deepEqual(bad.targetPath, ['n → few']);
  assert.deepEqual(compare(a, b.replace('brak', '{user}'), 'en', 'pl'), []);
});
test('probe exact values beyond the sample grid in nested branches', () => {
  const b =
    '{role,select, admin {{n,plural,=777{missing} other{{user}}}} other{{user}}}';
  assert.deepEqual(compare(b.replace('missing', '{user}'), b)[0].input, {
    role: 'admin',
    n: 777,
  });
});
test('offset is applied after checking exact selectors', () => {
  const b = '{n, plural, offset:1 =0 {zero} one {missing} other {#}}';
  assert.deepEqual(compare(b.replace('missing', '{u}'), b)[0].input, { n: 2 });
});
test('ordinal selection, quoted braces, nested tag scopes', () => {
  const msg = '{n,selectordinal, two{{x}} other{rest}}';
  assert.deepEqual(
    compare(msg, msg.replace('{x}', 'gone'), 'en', 'en')[0].input,
    { n: 2 },
  );
  assert.deepEqual(compare("'{x}'", "'{y}'"), []);
  assert.equal(
    compare('<a><b>{x}</b></a>', '<b><a>{x}</a></b>')[0].rule,
    'tagcontext',
  );
});
test('invalid, missing, extra, over-budget and mixed selectors cannot pass', () => {
  const huge = ['a', 'b', 'c']
    .map((k) => '{' + k + ',plural,other{#}}')
    .join('');
  const rows = audit(
    { a: 'ok', b: 'b', c: huge, d: '{x,select,other{a}}' },
    { a: '{bad', c: huge, d: '{x,plural,other{a}}', e: 'e' },
    'en',
    'es',
    rules,
  );
  assert.ok(rows.every((row) => row.status === 'incomplete'));
  assert.match(rows[2].error, /4096/);
  assert.match(rows[3].error, /mixed/);
});
test('all repaired examples pass the same 60 probes', () => {
  const rows = audit(data('en'), data('es.fixed'), 'en', 'es', rules);
  assert.equal(
    rows.reduce((sum, row) => sum + row.probes, 0),
    60,
  );
  assert.ok(rows.every((row) => row.status === 'sampled'));
});
test('CI exit codes for flagged, repaired and unreadable catalogs', () => {
  for (const [name, code] of [
    ['es', 1],
    ['es.fixed', 0],
    ['absent', 2],
  ]) {
    const child = spawnSync(
      process.execPath,
      ['cli.mjs', 'en', 'es', 'fixtures/en.json', 'fixtures/' + name + '.json'],
      { cwd: root },
    );
    assert.equal(child.status, code);
  }
});
test('a valid receipt for the wrong question fails', (t) => {
  const dir = temp(t);
  cpSync(archive, dir, { recursive: true });
  cpSync(join(dir, 'valueflow.json'), join(dir, 'tagcontext.json'));
  assert.throws(() => readPolicy(dir), /different rule/);
});
test('changing one byte in the image fails before analysis', (t) => {
  const dir = temp(t);
  cpSync(archive, dir, { recursive: true });
  const file = join(dir, 'files.v5'),
    b = readFileSync(file);
  b[b.length - 1] ^= 1;
  writeFileSync(file, b);
  assert.throws(() => readPolicy(dir), /untrusted pack/);
});
test('rebuild and replay all queries via a fresh MCP process', async (t) => {
  const dir = temp(t);
  const index = await capture(dir);
  assert.equal(index.sha256, pin);
  assert.equal(index.stateRoot, json(join(archive, 'index.json')).stateRoot);
  const fresh = readPolicy(dir);
  for (const key of Object.keys(rules))
    assert.equal(fresh[key].note, rules[key].note);
});
test('a new severity requires a new pin and changes the real decision', async (t) => {
  const dir = temp(t),
    source = join(dir, 'rules'),
    out = join(dir, 'proof');
  cpSync(join(root, 'rules'), source, { recursive: true });
  const path = join(source, 'markup.md');
  writeFileSync(
    path,
    readFileSync(path, 'utf8').replace(
      '"severity":"review"',
      '"severity":"block"',
    ),
  );
  const next = await capture(out, source);
  assert.notEqual(next.sha256, pin);
  assert.throws(() => readPolicy(out), /untrusted pack/);
  const revised = readPolicy(out, next.sha256);
  const check = (policy) =>
    audit(data('en'), data('es'), 'en', 'es', policy).find(
      (r) => r.key === 'order',
    ).status;
  assert.equal(check(rules), 'review');
  assert.equal(check(revised), 'block');
});
