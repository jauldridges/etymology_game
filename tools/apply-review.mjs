#!/usr/bin/env node
// Applies a person's review (from the review screen's "Copy my review") to the key files.
//   node tools/apply-review.mjs <review.json>
// The file holds { "<puzzle id>": { "<e|n>|<lang>|<word>": { "v": "ok" | "fix" | "remove", "note": "" } } }.
//   ok      the entry is marked reviewed
//   remove  the entry is taken out of the key
//   fix     the entry stays unreviewed; its note is listed for someone to act on
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export function applyReview(puzzle, decisions) {
  const report = { ok: 0, removed: [], fixes: [], unknown: [] };
  const seen = new Set();
  const pass = (kind) => (x) => {
    const key = `${kind}|${x.lang}|${x.word}`;
    const d = decisions[key];
    if (!d) return true;
    seen.add(key);
    if (d.v === 'ok') { x.reviewed = true; report.ok++; }
    if (d.v === 'fix') { x.reviewed = false; report.fixes.push({ key, note: d.note ?? '' }); }
    if (d.v === 'remove') { report.removed.push({ key, note: d.note ?? '' }); return false; }
    return true;
  };
  const out = { ...puzzle, entries: puzzle.entries.map((e) => ({ ...e })).filter(pass('e')) };
  if (puzzle.notRelated) out.notRelated = puzzle.notRelated.map((n) => ({ ...n })).filter(pass('n'));
  report.unknown = Object.keys(decisions).filter((k) => !seen.has(k));
  report.left = out.entries.filter((e) => !e.reviewed).length + (out.notRelated ?? []).filter((n) => !n.reviewed).length;
  return { puzzle: out, report };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node tools/apply-review.mjs <review.json>'); process.exit(1); }
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
  const review = JSON.parse(readFileSync(file, 'utf8'));
  for (const [id, decisions] of Object.entries(review)) {
    const path = join(repo, 'keys', `${id}.json`);
    const { puzzle, report } = applyReview(JSON.parse(readFileSync(path, 'utf8')), decisions);
    writeFileSync(path, `${JSON.stringify(puzzle, null, 2)}\n`);
    console.log(`${id}: ${report.ok} marked correct, ${report.removed.length} removed, ${report.fixes.length} to fix, ${report.left} still unreviewed`);
    for (const r of report.removed) console.log(`  removed ${r.key}${r.note ? `: ${r.note}` : ''}`);
    for (const f of report.fixes) console.log(`  fix ${f.key}: ${f.note || '(no note)'}`);
    for (const k of report.unknown) console.log(`  not in the key (skipped): ${k}`);
    if (report.left === 0) console.log(`  every entry is reviewed: "${id}" can be set to "status": "ready"`);
  }
}
