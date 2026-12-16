#!/usr/bin/env node
// Builds the review screen with every key file inside it.
//   node tools/build-review.mjs                  writes review.html (open from disk)
//   node tools/build-review.mjs --hosted <out>   page content only, for a host
//                                                that wraps the page (claude.ai artifact)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LANGUAGE_NAMES } from '../src/engine/puzzle.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(repo, p), 'utf8');
const schedule = JSON.parse(read('keys/schedule.json'));
const order = schedule.days.map((d) => d.puzzle);
const puzzles = {};
const files = readdirSync(join(repo, 'keys')).filter((f) => f.endsWith('.json') && f !== 'schedule.json').map((f) => JSON.parse(read(`keys/${f}`)));
files.sort((a, b) => (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999));
for (const p of files) puzzles[p.id] = p;

const safe = (s) => s.replace(/</g, '\\u003c');
const content = `<title>Roots word review</title>
<style>
${read('src/review/review.css')}</style>
<div id="rv"></div>
<script>window.REVIEW_DATA = ${safe(JSON.stringify({ puzzles, names: LANGUAGE_NAMES }))};</script>
<script>
${read('src/review/review.js').replace(/<\/(script)/gi, '<\\/$1')}</script>
`;
const hostedAt = process.argv.indexOf('--hosted');
if (hostedAt > -1) {
  writeFileSync(process.argv[hostedAt + 1], content);
  console.log(`wrote ${process.argv[hostedAt + 1]} (${Math.round(content.length / 1024)} KB)`);
} else {
  writeFileSync(join(repo, 'review.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
<!-- Built by tools/build-review.mjs. Do not edit by hand. -->
${content}</body>
</html>
`);
  console.log(`wrote review.html (${Object.keys(puzzles).length} puzzles)`);
}
