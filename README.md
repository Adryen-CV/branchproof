# BranchProof

**One note works. Two lose the sender.** Both catalogs contain `{who}` and `{n}`. Checking the set of variables misses this Spanish translation bug.

| Input | English | Spanish before | Spanish after |
| --- | --- | --- | --- |
| n = 1 | Ana sent one note | Ana envió una nota | Ana envió una nota |
| n = 2 | Ana sent 2 notes | Se enviaron 2 notas | Ana envió 2 notas |

BranchProof probes matching inputs through two ICU MessageFormat catalogs, then compares the data and rich-text tags on the selected paths. A pinned Knolo Knowledge Image supplies the probe policy, comparison groups and severities. Each finding carries the receipt for its rule.

[Sample audit in English and Spanish](SAMPLE.md) · [Try the checker](#try-it) · [Request a catalog review](#catalog-review)

## Try it

Open [review.html](review.html) locally to switch between the original and repaired results, with no server or installation. To reproduce them, use Node 22 or 24 with full ICU support and npm.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run demo
node report.mjs
```

After installation, all checks run locally. The five synthetic messages exercise 60 input pairs. The demo exits successfully with two blocks (missing sender and escaped counter), one review (ID outside a link) and two clean samples. The repaired fixture passes the same 60 probes. The tests also cover Polish category differences, nested choices, offsets, exact selectors beyond the sample set and English ordinals.

## Run on a translation pull request

```sh
node cli.mjs en es fixtures/en.json fixtures/es.json
node cli.mjs en es fixtures/en.json fixtures/es.fixed.json
```

Replace the two locale tags and two flat JSON dictionaries with your own. Use unique message IDs and string values. The first command exits 1 and the second exits 0. Exit 2 means incomplete input or a failed check, including a missing key, invalid syntax or an oversized grid. Output is JSON. Treat reports as private if keys, selector labels or argument names are sensitive. Catalogs never enter the image. Only the three public rule identifiers go to Knolo.

Each row reports the first differing input per comparison rule, both branch paths and multiset differences. Inspect the affected translation with that input. Moving words is fine. Moving an ID outside its link deserves a human decision.

## What the receipts establish

[Probe selection](rules/paths.md) · [Data flow](rules/values.md) · [Rich text](rules/markup.md) · [All verify and cite outputs](proof/index.json)

| Pin for [proof/files.v5](proof/files.v5) | Value |
| --- | --- |
| SHA-256 | `869743a6650f5ff0b8b2e6d3203ca710fb301ef2d1a2d1ace18d74c91fbf6783` |
| stateRoot | `sha256-d9fef864e458362b14da3562c07749c0ec24c66a9179559e388c643ba3fbad6b` |

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/valueflow.json --pack proof/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/valueflow.json --pack proof/files.v5
npm run rebuild
```

[proof.mjs](proof.mjs) builds from an allowlist of three notes with knolo-box, exports only files, then mounts the copy in a fresh stdio MCP server. It searches once per rule, reads each hit, compares its text to the source and exports a caller-redacted query receipt. Rebuilds go to `output/` and leave the shipped proof untouched. Timestamps and receipt IDs can differ. The tests require the same image bytes and state root.

At audit time the checker pins the image, replays all three receipts, checks the query terms, allowed object, source path and citation digest, then reads the JSON directives directly from those image objects. No policy code is executed. A valid receipt for a different rule fails. The final test changes link scope from review to block in a temporary pack. The default pin rejects it. Explicitly trusting the new pin changes the verdict on the same input.

A receipt verifies retrieval and authorization integrity. It cannot certify translation quality, authorship, or a diagnostic. Compare the pin with one you trust independently.

## Limits

This is a bounded structural check for ICU messages. It cannot evaluate prose, currency or date styles, or every numeric input. Literal-only changes and rare plural cases outside the grid may be missed. Differences can be intentional. The checker currently caps each string at 8,192 UTF-16 code units and the policy caps each message at 4,096 combinations. Mixed numeric and text selectors on one variable are unsupported. Use trusted project catalogs.

## Catalog review

For teams shipping an English and Spanish interface, a **US$75 fixed-scope review** covers one pair of public flat JSON catalogs with up to 250 ICU message IDs. Receive a list of reproducible mismatches, suggested fixes for up to five affected messages and a rerun showing what changed. The review uses AI assistance and checks message structure. It does not certify translation quality.

**Revisión de inglés a español por US$75.** Incluye hasta 250 mensajes de un par de archivos JSON públicos, un informe de fallos reproducibles, propuestas de corrección para un máximo de cinco mensajes y una segunda comprobación. La revisión con IA se centra en la estructura de los mensajes.

[See the sample / Ver ejemplo](SAMPLE.md) · [Ask about availability / Consultar disponibilidad](https://github.com/Adryen-CV/branchproof/issues/new?template=catalog-review.yml)

Inquiries are public and nonbinding. Share only the public project URL, locales and approximate key count. Keep payment and personal details private. Scope and timing must be confirmed before any work or payment. The checker remains free under Apache-2.0.

## License and provenance

Apache-2.0. Original rule notes, synthetic fixtures, code and generated examples created and tested by OpenAI Codex at the entrant's request for [Knolo Challenge #294, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). The human operator of Adryen-CV is the entrant. npm dependencies retain their own licenses. See the upstream [mount guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md).
