// End-to-end check of dist/ in Chrome, served from a subfolder. CHROME must point to a Chrome binary.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { server } from '../scripts/serve.mjs';

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const U = `http://127.0.0.1:${server.address().port}/lid/`;
const b = await chromium.launch({ executablePath: process.env.CHROME });
const qs = JSON.parse(readFileSync(new URL('../dist/data/questions.json', import.meta.url)));
const byId = new Map(qs.map((q) => [q.id, q]));
const get = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lid.v1')));
const step = (t) => console.log('ok', t);
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 412, height: 860 }, ...o }); const p = await c.newPage(); p.setDefaultTimeout(5000); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); return [c, p]; };

async function offline() {
  const [c, p] = await open();
  await p.goto(U);
  await p.waitForSelector('text=works without internet');
  await c.setOffline(true); server.closeAllConnections();
  await p.reload(); await p.waitForSelector('.sign');
  for (const q of qs.filter((x) => x.image?.src)) assert.ok(await p.evaluate(async (s) => { const i = new Image(); i.src = 'data/' + s; await i.decode(); return i.naturalWidth > 0; }, q.image.src));
  assert.ok(await p.evaluate(() => document.fonts.load('16px "Sofia Sans"').then((f) => f.length)));
  const p2 = await c.newPage(); await p2.goto(U + '?x=1#/exam'); await p2.waitForSelector('text=Start exam');
  await p.goto(U + '#/about'); const credits = await p.textContent('main');
  for (const q of qs.filter((x) => x.image?.credit)) {
    assert.ok(credits.includes(q.image.credit));
    await p.goto(U + '#/questions'); await p.fill('#term', q.question.de); await p.click(`[data-id=${q.id}]`);
    assert.equal(await p.textContent('figcaption'), `Photo: ${q.image.credit}`);
  }
  assert.deepEqual(p.errors, []); step('works offline after first load, with every picture and the font');
  await c.close();
}
async function practice() {
  const [c, p] = await open();
  await p.goto(U); await p.click('[data-do=next]');
  let right = 0;
  for (let k = 0; k < 20; k++) {
    await p.waitForFunction((n) => document.querySelector('.where')?.textContent === `${n} of 20`, k + 1);
    const s = await get(p), q = byId.get(s.run.ids[k]);
    const ok = k % 4 !== 0, pick = ok ? q.answer : (q.answer + 1) % 4; right += ok;
    if (k === 1) { assert.equal(await p.locator('.en').count(), 0); await p.keyboard.press('t'); assert.ok(await p.locator('.en').count() >= 5); await p.keyboard.press('t'); }
    if (k === 2) { await p.reload(); await p.waitForSelector('#opt-0'); }
    if (k % 2) await p.keyboard.press(String(pick + 1)); else await p.click(`#opt-${pick}`);
    assert.match(await p.textContent('.verdict'), ok ? /^Correct/ : /^Not right/);
    assert.equal(await p.locator('.opt.right [lang=de]').textContent(), q.options[q.answer].de);
    assert.ok(await p.locator('.why [lang=de]').count());
    assert.deepEqual(await p.locator('.links a').evaluateAll((l) => l.map((a) => a.href)), (q.explanationSources ?? []).map((x) => new URL(x.url).href));
    await p.click('#next');
  }
  assert.equal(await p.textContent('h1'), `${right} of 20 right`);
  await p.goto(U + '#/'); assert.match(await p.textContent('[data-do=mistakes]'), /5 to review/);
  await p.click('[data-do=mistakes]'); assert.equal((await get(p)).run.ids.length, 5);
  assert.deepEqual(p.errors, []); step('practice, translation toggle, keyboard, reload and mistakes');
  await c.close();
}
async function exam() {
  const [c, p] = await open();
  await p.goto(U); await p.click('[data-do=next]'); await p.click('#en-switch');
  await p.goto(U + '#/exam'); await p.click('[data-do=examstart]'); await p.waitForSelector('#opt-0');
  assert.equal(await p.locator('.en').count(), 0, 'exam starts in German only');
  const { ids } = (await get(p)).exam;
  for (let k = 0; k < 33; k++) { const q = byId.get(ids[k]); await p.click(`#opt-${k < 17 ? q.answer : (q.answer + 1) % 4}`); assert.equal(await p.locator('.right, .wrong, .why').count(), 0, 'no feedback during exam'); if (k < 32) await p.click('#next'); }
  await p.click('.bar [data-do=handin]'); await p.click('#ask [value=yes]');
  await p.waitForSelector('text=Passed, 17 of 33'); assert.equal(await p.locator('.review .question').count(), 16);
  step('exam with 17 right passes, feedback only at the end');
  // Time runs out while the app is closed.
  await p.goto(U + '#/exam'); await p.click('[data-do=examstart]'); await p.waitForSelector('#opt-0'); await p.click('#opt-0');
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('lid.v1')); s.exam.start -= 4e6; s.exam.deadline -= 4e6; localStorage.setItem('lid.v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForSelector('text=Time used: 60:00'); assert.equal((await get(p)).exams.length, 2);
  assert.deepEqual(p.errors, []); step('exam hands itself in after 60 minutes');
  await c.close();
}
async function layout() {
  const [c, p] = await open();
  await p.goto(U); await p.click('[data-do=all]'); await p.waitForSelector('#opt-0');
  const screens = ['#/', '#/run', '#/exam', '#/questions', '#/settings', '#/about'];
  for (const w of [320, 412, 768, 1280]) {
    await p.setViewportSize({ width: w, height: 800 });
    for (const s of screens) { await p.goto(U + s); await p.waitForTimeout(30); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${s} overflows at ${w}`); }
  }
  await p.setViewportSize({ width: 320, height: 700 });
  for (const q of qs) { // every question, answered, with English on
    const wide = await p.evaluate((id) => { const s = JSON.parse(localStorage.getItem('lid.v1')); s.settings.showEn = true; s.run = { title: 'x', ids: [id], i: 0, answers: { [id]: 0 } }; localStorage.setItem('lid.v1', JSON.stringify(s)); location.hash = '#/run'; dispatchEvent(new StorageEvent('storage', { key: 'lid.v1' })); return document.documentElement.scrollWidth > innerWidth || !document.querySelector('.why'); }, q.id);
    assert.ok(!wide, `${q.id} overflows at 320 or has no explanation`);
  }
  assert.deepEqual(p.errors, []); step('no sideways scrolling at 320 to 1280, all 310 questions at 320');
  await c.close();
}
async function backup() {
  const [c, p] = await open({ acceptDownloads: true });
  await p.goto(U); await p.click('[data-do=next]'); await p.click('#opt-0');
  await p.goto(U + '#/settings');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-do=export]')]);
  const f = await d.path(), before = (await get(p)).answers;
  await p.click('[data-do=reset]'); await p.click('#ask [value=yes]'); await p.waitForSelector('text=Progress deleted'); assert.deepEqual((await get(p)).answers, {});
  await p.setInputFiles('#import', { name: 'b.json', mimeType: 'application/json', buffer: readFileSync(f) }); await p.click('#ask [value=yes]');
  await p.waitForSelector('text=Backup loaded'); assert.deepEqual((await get(p)).answers, before);
  assert.deepEqual(p.errors, []); step('backup, delete and restore');
  await c.close();
}
async function update() {
  const [c, p] = await open(), f = new URL('../dist/sw.js', import.meta.url), old = readFileSync(f, 'utf8');
  await p.goto(U); await p.waitForSelector('text=works without internet'); await p.reload();
  try {
    writeFileSync(f, old.replace(/VERSION = '/, "VERSION = 'next"));
    await p.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await p.click('text=Update now'); await p.waitForFunction(async () => (await caches.keys()).join().includes('next') && (await caches.keys()).length === 1);
  } finally { writeFileSync(f, old); }
  step('update offered and applied'); await c.close();
}
try { await Promise.all([practice(), exam(), layout(), backup()]); await offline(); await update(); console.log('all passed'); } catch (e) { console.error(e); process.exitCode = 1; } finally { await b.close(); server.close(); server.closeAllConnections(); }
