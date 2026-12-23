import { audit } from './engine.mjs';
import { json, readPolicy, pin, root } from './proof.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const rules = readPolicy();
const read = (name) => json(join(root, 'fixtures', name + '.json'));
const en = read('en'),
  es = read('es'),
  fixed = read('es.fixed');
const scan = (target) => audit(en, target, 'en', 'es', rules);
const original = scan(es),
  repaired = scan(fixed);
const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const total = original.reduce((n, r) => n + r.probes, 0);
const issues = original.filter((row) => row.findings.length);
const captions = {
  inbox: 'Who sent the notes?',
  order: 'Is the order ID still clickable?',
  count: 'Will the count display as a number?',
};
const detail = {
  inbox:
    'The singular keeps the sender. The plural loses it. Even a full list of variable names would look right.',
  order:
    'The ID is still there, but it moved outside the link. A reviewer can decide whether the smaller click target was intentional.',
  count:
    'Apostrophes escape the pound sign. The user sees a literal # instead of a seat count.',
};
const cards = issues
  .map((row) => {
    const {
      key,
      findings: [f],
    } = row;
    const after = repaired.find((r) => r.key === key);
    const witness =
      Object.entries(f.input)
        .map(([k, v]) => k + ' = ' + v)
        .join(', ') || 'all inputs';
    return `<article>
  <header><span class="${row.status}">${row.status}</span> <code>${key} / ${esc(witness)}</code></header>
  <h2>${captions[key]}</h2><p>${detail[key]}</p>
  <section><b>EN</b><code>${esc(en[key])}</code></section>
  <section class="old"><b>ES</b><code>${esc(es[key])}</code></section>
  <section class="new"><b>ES</b><code>${esc(fixed[key])}</code></section>
  <footer><span class="old">Missing · ${esc(f.missing[0].join(' / '))}</span>
  <span class="new">Rechecked · ${after.probes} probes · ${after.status}</span>
  <a href="proof/${f.rule}.json">${f.rule} ↗</a></footer>
  <details><summary>Why this rule?</summary><p>${esc(rules[f.rule].note)}</p>
  <code>${f.receipt}</code></details></article>`;
  })
  .join('\n');

const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BranchProof · Translation review</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;max-width:900px;padding:36px 5%;color:#1a2140;background:#f5f4ee;font:17px/1.5 system-ui,sans-serif}
nav,header,footer{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
nav{padding-bottom:18px;border-bottom:2px solid}nav strong{letter-spacing:-.6px;font-size:22px}nav small,header,footer,summary,label{font-size:14px;font-weight:650}
h1{font-size:clamp(36px,6vw,62px);line-height:1.04;letter-spacing:-.055em;max-width:620px;margin:42px 0 20px}
p{max-width:65ch;color:#48506b}code{font:14px/1.55 ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
label{display:inline-block;background:#1a2140;color:white;border-radius:7px;padding:11px 16px;cursor:pointer}
input{accent-color:#ed632f;vertical-align:middle;width:19px;height:19px;margin-right:8px}
article{background:white;border:1px solid #deded8;border-radius:14px;padding:clamp(16px,4vw,30px);margin:22px 0}
header span{padding:4px 11px;border-radius:20px;text-transform:uppercase;font-size:12px;letter-spacing:.08em}
.block{background:#ffded4;color:#912710}.review{background:#ffedab;color:#695000}
h2{font-size:clamp(21px,4vw,28px);letter-spacing:-.035em;margin-bottom:0}article p{margin-top:8px}
section{display:grid;grid-template-columns:35px 1fr;background:#f3f5fb;border-radius:6px;margin:6px 0;padding:13px}
b{font-size:13px}section.old{background:#fff1eb}section.new{background:#e6f8ea}
footer{margin:16px 0;color:#495474}a{color:#2947b8;text-underline-offset:3px}summary{cursor:pointer}
.new,#repair:checked~main .old{display:none}#repair:checked~main section.new{display:grid}#repair:checked~main span.new{display:inline}
aside{font-size:14px;margin-top:30px;border-top:1px solid #bfbfb9;padding-top:16px}
</style>
<nav><strong>⑂ BranchProof</strong><small>ICU messages &nbsp; / &nbsp; EN → ES</small></nav>
<h1>One note works.<br>Two lose the sender.</h1>
<p>${total} input checks across ${original.length} messages found ${issues.length} differences. Compare the original findings with the corrected Spanish catalog. The examples below show the first input that exposed each issue.</p>
<input id="repair" type="checkbox"><label for="repair">Show corrected translations and results</label>
<main>${cards}</main>
<aside><strong>What passed?</strong> The dispatch and items messages preserve values even when word order changes. A clean sample cannot guarantee a correct translation.
<p>This offline report was generated from both fixture runs. The receipts verify which rules were retrieved. Run <code>npm test</code> to reproduce the checks.</p>
<a href="proof/index.json">Knolo proof index ↗</a> · <a href="rules/paths.md">Probe policy ↗</a><p>Image SHA-256 <code>${pin}</code></p></aside></html>`;
writeFileSync(join(root, 'review.html'), html + '\n');
