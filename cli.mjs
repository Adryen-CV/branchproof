import { join } from 'node:path';
import { audit } from './engine.mjs';
import { readPolicy, root, json, pin } from './proof.mjs';

try {
  const args = process.argv.slice(2);
  if (args.length && args.length !== 4)
    throw Error('Usage: node cli.mjs en es en.json es.json');
  const [from, to, src, dst] = args.length
    ? args
    : [
        'en',
        'es',
        join(root, 'fixtures/en.json'),
        join(root, 'fixtures/es.json'),
      ];
  const rules = readPolicy();
  const rows = audit(json(src), json(dst), from, to, rules);
  const receipts = Object.fromEntries(
    Object.values(rules).map((rule) => [rule.id, rule.receipt]),
  );
  console.log(JSON.stringify({ from, to, pin, receipts, rows }, null, 2));
  if (rows.some((row) => row.status === 'incomplete')) process.exitCode = 2;
  else if (args.length && rows.some((row) => row.status !== 'sampled'))
    process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
