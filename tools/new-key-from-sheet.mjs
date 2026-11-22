#!/usr/bin/env node
// Builds a new key file from a sheet that lists each word's tier, plus a
// metadata file for the root, lookalikes and notes.
//   node tools/new-key-from-sheet.mjs annotations/<id>.txt
// Reads annotations/<id>.meta.json beside the sheet and writes keys/<id>.json,
// then runs tools/annotate.mjs to add definitions and word parts.
// Sheet lines: lang | word | tier | definition | source | parts
// Every entry is written unreviewed. Refuses to overwrite a key unless --force.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LANGUAGE_NAMES } from '../src/engine/puzzle.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const sheet = process.argv[2];
if (!sheet) { console.error('usage: node tools/new-key-from-sheet.mjs <sheet.txt> [--force]'); process.exit(2); }
const meta = JSON.parse(readFileSync(sheet.replace(/\.txt$/, '.meta.json'), 'utf8'));
const out = join(repo, 'keys', `${meta.id}.json`);
if (existsSync(out) && !process.argv.includes('--force')) {
  console.error(`${out} exists; edit it by hand, or pass --force to rebuild it from the sheet`);
  process.exit(1);
}

const { pathOverrides = {}, ...puzzle } = meta;
const rootName = `Latin ${meta.root.form}`;
puzzle.entries = readFileSync(sheet, 'utf8').split('\n')
  .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => {
    const [lang, raw, tier, , source] = l.split('|').map((c) => c.trim());
    const m = raw.match(/^(.*?)\s*\(([^)]*)\)$/);
    const word = m ? m[1] : raw;
    const L = LANGUAGE_NAMES[lang];
    // The path names the root, the older word the parts belong to (when the
    // sheet gives one), and the language. Nothing is added in between.
    const via = source && !source.startsWith('English') ? ` → ${source}` : '';
    const path = pathOverrides[`${lang}|${word}`] ?? `${rootName}${via} → ${L}`;
    return { word, lang, tier, ...(m ? { gloss: m[2] } : {}), path, variants: [], reviewed: false };
  });
puzzle.notRelated = (meta.notRelated ?? []).map((n) => ({ ...n, reviewed: false }));

writeFileSync(out, JSON.stringify(puzzle, null, 2) + '\n');
console.log(`wrote keys/${meta.id}.json  ${puzzle.entries.length} entries`);
execFileSync(process.execPath, [join(repo, 'tools/annotate.mjs'), out, sheet], { stdio: 'inherit' });
