#!/usr/bin/env node
// Phone-sized end-to-end run: plays the three starter puzzles start to finish,
// checks the share block copies, runs a blitz, and saves screenshots.
//   node test/e2e.mjs [outDir]
// Needs Playwright with Chromium installed.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const outDir = process.argv[2] ?? 'e2e-shots';
mkdirSync(outDir, { recursive: true });

const port = 8765;
const server = spawn(process.execPath, [fileURLToPath(new URL('../tools/serve.mjs', import.meta.url)), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const base = `http://localhost:${port}/`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.slice(0, -1) });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

async function noHorizontalScroll() {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `page scrolls sideways by ${overflow}px`);
}

async function type(word) {
  await page.fill('#rg-word', word);
  await page.press('#rg-word', 'Enter');
  return (await page.textContent('.rg-feedback')).trim();
}

// Opens a page; a first visit shows "How to play", which is dismissed.
async function open(pg, url) {
  await pg.goto(url);
  await pg.waitForSelector('.rg-root, [data-act="how-done"]');
  if (await pg.locator('[data-act="how-done"]').count()) {
    await pg.click('[data-act="how-done"]');
    await pg.waitForSelector('.rg-root');
  }
  if (await pg.locator('[data-tip="next"]').count()) {
    await pg.click('[data-tip="next"]'); // the language tip
    await pg.evaluate(() => { // and no play-screen tips either
      const k = Object.keys(localStorage).find((x) => x.endsWith(':settings'));
      const v = JSON.parse(localStorage.getItem(k));
      v.tips = { today: true, play: true };
      localStorage.setItem(k, JSON.stringify(v));
    });
    await pg.reload();
    await pg.waitForSelector('.rg-root');
  }
}

async function pickAllLanguages() {
  while (await page.locator('.rg-lang[aria-pressed="false"]').count()) {
    await page.locator('.rg-lang[aria-pressed="false"]').first().click();
  }
}

// A first visit explains the game, then plays in English only.
await page.goto(`${base}?puzzle=caput`);
await page.waitForSelector('.rg-how');
await noHorizontalScroll();
await page.screenshot({ path: `${outDir}/how-to-play.png`, fullPage: true });
await page.click('[data-act="how-done"]');
// A pop-up points at the language picker.
assert.ok((await page.textContent('.rg-tip')).includes('Choose your languages'));
assert.ok(await page.locator('.rg-langpick.rg-tip-target').count(), 'the tip marks what it describes');
await noHorizontalScroll();
await page.screenshot({ path: `${outDir}/tip-languages.png` });
await page.click('[data-tip="next"]');
assert.equal(await page.locator('.rg-tip').count(), 0);
assert.deepEqual(await page.$$eval('.rg-lang[aria-pressed="true"]', (b) => b.map((x) => x.dataset.lang)), ['en'], 'English alone is the default');
const enTotal = Number(await page.textContent('.rg-section strong'));
await page.click('.rg-lang[data-lang="en"]');
assert.equal(await page.locator('.rg-lang[aria-pressed="true"]').count(), 1, 'the last language cannot be turned off');
await page.click('.rg-lang[data-lang="es"]');
assert.ok(Number(await page.textContent('.rg-section strong')) > enTotal, 'adding a language adds its words');
await page.click('.rg-lang[data-lang="es"]');
await noHorizontalScroll();
await page.screenshot({ path: `${outDir}/today-english.png`, fullPage: true });

// Feedback cards: a find, a miss, a close lookalike, another language, a hint.
await page.click('[data-act="start"]');
// Three pop-ups on the first puzzle: the stems, hints, finishing.
assert.ok((await page.textContent('.rg-tip')).includes('Look for these pieces'));
await page.click('[data-tip="next"]');
assert.ok((await page.textContent('.rg-tip')).includes('hint'));
assert.ok(await page.locator('[data-act="hint"].rg-tip-target').count());
await noHorizontalScroll();
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/tip-hint.png` });
await page.click('[data-tip="next"]');
assert.ok((await page.textContent('.rg-tip')).includes('Finish'));
await page.click('[data-tip="next"]');
assert.equal(await page.locator('.rg-tip').count(), 0);
await page.reload();
await page.click('[data-act="continue"]');
assert.equal(await page.locator('.rg-tip').count(), 0, 'tips show once');
assert.equal(await page.locator('.rg-tab').count(), 0, 'one language shows no tabs');
assert.equal(await page.locator('.rg-accents').count(), 0, 'English needs no accent keys');
await type('decapitate');
assert.ok(await page.locator('.rg-fb-good').isVisible());
assert.ok((await page.textContent('.rg-rank')).includes(`of ${enTotal}`), 'the total counts English words only');
await type('cabeza');
assert.ok((await page.textContent('.rg-fb-close')).includes('Spanish'), 'a word in another language is recognised, not scored');
assert.ok((await page.textContent('.rg-rank')).includes('1 of'), 'and it adds nothing');
await page.waitForTimeout(500);
await page.screenshot({ path: `${outDir}/feedback-other-language.png` });
await page.click('[data-act="hint"]');
assert.ok(await page.locator('.rg-fb-hint').isVisible());
assert.ok((await page.textContent('.rg-fb-hint')).includes('English'));
await page.waitForTimeout(500);
await page.screenshot({ path: `${outDir}/feedback-hint.png` });
await type('decapitate');
await type('captain');
assert.ok(await page.locator('.rg-fb-good').isVisible());
await page.screenshot({ path: `${outDir}/feedback-found.png` });
await type('banana');
assert.ok(await page.locator('.rg-fb-miss').isVisible());
await page.screenshot({ path: `${outDir}/feedback-miss.png` });
await type('capture');
assert.ok(await page.locator('.rg-fb-close').isVisible());
await page.screenshot({ path: `${outDir}/feedback-close.png` });
await page.click('[data-act="finish"]');
await page.waitForSelector('.rg-result');
const enShare = await page.textContent('.rg-share pre');
assert.ok(enShare.includes('1 hint') && /\nEN [■□]{8}$/.test(enShare.trim()), 'share shows hints and ends with the English bar');
assert.equal(enShare.trim().split('\n').length, 3, 'one bar: English only');
assert.deepEqual(await page.$$eval('.rg-col', (c) => c.map((x) => x.dataset.lang)), ['en'], 'the key shows the language played');
await noHorizontalScroll();
await page.locator('.rg-family').scrollIntoViewIfNeeded();
await page.screenshot({ path: `${outDir}/reveal-english.png` });
await page.click('[data-act="more-langs"]');
assert.equal(await page.locator('.rg-col').count(), 4, 'the other languages are one tap away');
assert.ok((await page.textContent('.rg-col[data-lang="es"] .rg-col-count')).includes('not played'));
await page.evaluate(() => localStorage.clear());

// "Add Spanish" on the other-language card adds the language and credits the word.
await open(page, `${base}?puzzle=caput`);
await page.click('[data-act="start"]');
await type('cabeza');
await page.click('[data-addlang]');
assert.equal(await page.locator('.rg-tab').count(), 2, 'English and Spanish tabs');
assert.ok((await page.textContent('.rg-tab[data-lang="es"]')).includes('1 /'), 'the Spanish word is credited');
await noHorizontalScroll();
await page.evaluate(() => localStorage.clear());

const STARTERS = [
  { date: '2026-11-18', id: 'caput', words: ['chef', 'cabeza', 'cabeca', 'capital', 'precipice', 'chapitre', 'capture', 'chef', 'zebra'] },
  { date: '2026-11-19', id: 'graphein', words: ['telegrama', 'grammar', 'paragraphe', 'glamour', 'grape'] },
  { date: '2026-11-20', id: 'hus', words: ['house', 'Haus', 'huis', 'hus', 'Gewachshaus', 'husband', 'hut'] },
];

for (const s of STARTERS) {
  await open(page, `${base}?date=${s.date}`);
  await pickAllLanguages();
  await noHorizontalScroll();
  await page.screenshot({ path: `${outDir}/${s.id}-1-today.png`, fullPage: true });
  await page.click('[data-act="start"]');
  const log = [];
  for (const w of s.words) log.push(`${w}: ${await type(w)}`);
  console.log(`\n${s.id}\n  ${log.join('\n  ')}`);
  await noHorizontalScroll();
  await page.screenshot({ path: `${outDir}/${s.id}-2-play.png` });
  assert.ok(await page.locator('.rg-fb').isVisible(), 'every answer shows a feedback card');
  await page.click('[data-act="finish"]');
  await page.waitForSelector('.rg-result');
  await page.click('[data-act="copy"]');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const shown = await page.textContent('.rg-share pre');
  assert.equal(copied, shown, 'clipboard matches the share block');
  console.log(`  share:\n    ${copied.split('\n').join('\n    ')}`);
  await noHorizontalScroll();
  await page.screenshot({ path: `${outDir}/${s.id}-3-reveal.png` });

  // The key: one column per language, English first; tapping one zooms in.
  const colLangs = await page.$$eval('.rg-col', (cols) => cols.map((c) => c.dataset.lang));
  assert.equal(colLangs[0], 'en', 'English is the first column');
  await page.locator('.rg-family').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/${s.id}-4-columns.png` });
  await page.click(`.rg-col[data-lang="${colLangs[1]}"] .rg-col-head`);
  assert.equal(await page.locator('.rg-col:visible').count(), 1, 'zoom shows one column');
  assert.ok(await page.locator('.rg-col.is-active .rg-chip-root').first().isVisible(), 'zoom shows word parts');
  await noHorizontalScroll();
  await page.screenshot({ path: `${outDir}/${s.id}-5-zoomed.png` });
  await page.click('.rg-zoom-back');
  assert.equal(await page.locator('.rg-col:visible').count(), colLangs.length, 'back shows every column');
}

// Checks of specific behaviours
const caputLog = (await (async () => {
  await page.goto(`${base}?date=2026-11-18`);
  await page.waitForSelector('.rg-result, [data-act="reveal"]');
  return page.textContent('main');
})());
assert.ok(caputLog.includes('See your result'), 'a finished puzzle offers its result, not a replay');

// Blitz with a short clock: start, find a word, let it run out.
await open(page, `${base}?puzzle=bonus`);
await pickAllLanguages();
await page.click('[data-act="blitz"]');
assert.equal(await page.locator('[data-act="hint"]').count(), 0, 'no hints in a blitz');
await page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.includes('progress:free:bonus'));
  const p = JSON.parse(localStorage.getItem(key));
  p.blitzEndsAt = Date.now() + 2500;
  localStorage.setItem(key, JSON.stringify(p));
});
await page.reload();
await page.click('[data-act="continue"]');
console.log(`\nblitz: ${await type('bueno')}`);
await page.waitForSelector('.rg-result', { timeout: 6000 });
assert.ok((await page.textContent('.rg-share pre')).includes('60s blitz'));
await page.screenshot({ path: `${outDir}/blitz-reveal.png` });

// Streak: words found on two days running.
assert.ok((await (async () => { await page.goto(`${base}?date=2026-11-20`); await page.waitForSelector('.rg-kicker'); return page.textContent('.rg-kicker'); })()).includes('Streak: 3 days'), 'three days in a row');

// Archive
await page.goto(`${base}?date=2026-11-20`);
await page.click('[data-act="archive"]');
await page.waitForSelector('.rg-archive');
await noHorizontalScroll();
await page.screenshot({ path: `${outDir}/archive.png` });
const archiveText = await page.textContent('.rg-archive');
assert.ok(archiveText.includes('No. 3') && !archiveText.includes('No. 4'), 'archive hides future puzzles');

// Dark mode
const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
const dp = await dark.newPage();
await open(dp, `${base}?date=2026-11-19`);
await dp.screenshot({ path: `${outDir}/graphein-dark.png` });

assert.deepEqual(errors, [], `page errors: ${errors.join('; ')}`);
await browser.close();
server.kill();
console.log(`\nAll end-to-end checks passed. Screenshots in ${outDir}/`);
