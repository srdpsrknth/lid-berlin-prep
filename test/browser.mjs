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
const get = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lid.v2')));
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
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('lid.v2')); s.exam.start -= 4e6; s.exam.deadline -= 4e6; localStorage.setItem('lid.v2', JSON.stringify(s)); });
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
    const wide = await p.evaluate((id) => { const s = JSON.parse(localStorage.getItem('lid.v2')); s.settings.showEn = true; s.run = { title: 'x', ids: [id], i: 0, answers: { [id]: 0 } }; localStorage.setItem('lid.v2', JSON.stringify(s)); location.hash = '#/run'; dispatchEvent(new StorageEvent('storage', { key: 'lid.v2' })); return document.documentElement.scrollWidth > innerWidth || !document.querySelector('.why'); }, q.id);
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
  const f = await d.path(), before = (await get(p)).events;
  await p.click('[data-do=reset]'); await p.click('#ask [value=yes]'); await p.waitForSelector('text=Progress deleted'); assert.deepEqual((await get(p)).events, []);
  await p.setInputFiles('#import', { name: 'b.json', mimeType: 'application/json', buffer: readFileSync(f) }); await p.click('#ask [value=yes]');
  await p.waitForSelector('text=Backup added'); assert.deepEqual((await get(p)).events, before);
  assert.deepEqual(p.errors, []); step('backup, delete and restore');
  await c.close();
}
// Stands in for GitHub: one repository with one file, the same status codes, and a conflict on a stale sha.
function fakeGitHub() {
  const gh = { file: null, sha: 0, puts: 0, private: true, down: false, status: 0, beforePut: null };
  gh.route = (c) => c.route('https://api.github.com/**', async (r) => {
    const q = r.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' };
    const send = (status, json = {}) => r.fulfill({ status, headers: cors, json });
    if (q.method() === 'OPTIONS') return send(204);
    if (gh.down) return r.abort();
    if (gh.status) return send(gh.status);
    if (q.headers().authorization !== `Bearer ${KEY}`) return send(401);
    if (!q.url().includes('/repos/anna/progress')) return send(404);
    if (!q.url().includes('/contents/')) return send(200, { private: gh.private });
    if (q.method() === 'GET') return gh.file ? send(200, { sha: String(gh.sha), content: Buffer.from(gh.file).toString('base64').replace(/(.{60})/g, '$1\n') }) : send(404);
    if (gh.beforePut) { const f = gh.beforePut; gh.beforePut = null; f(); }
    const body = q.postDataJSON();
    if (gh.file && body.sha !== String(gh.sha)) return send(409);
    gh.file = Buffer.from(body.content, 'base64').toString(); gh.sha++; gh.puts++;
    return send(gh.sha === 1 ? 201 : 200);
  });
  return gh;
}
const KEY = 'github_pat_TEST_only';
const connect = async (p, repo = 'anna/progress', key = KEY) => { await p.goto(U + '#/settings'); await p.fill('#sync-repo', repo); await p.fill('#sync-token', key); await p.click('#connect-go'); };
const answer = async (p) => { await p.goto(U + '#/'); await p.click('[data-do=next]'); await p.click('#opt-0'); };
const syncNow = async (p) => { await p.goto(U + '#/settings'); await p.click('[data-do=syncnow]'); await p.waitForFunction(() => document.getElementById('sync-status').textContent !== 'Syncing'); return p.textContent('#sync-status'); };
const count = async (p) => (await get(p)).events.length;

async function sync() {
  const gh = fakeGitHub(), [c1, a] = await open(), [c2, b2] = await open({ acceptDownloads: true });
  await gh.route(c1); await gh.route(c2);
  await a.goto(U); await answer(a); await b2.goto(U); await answer(b2);
  // Wrong inputs are refused before anything is stored.
  for (const [repo, key, text] of [['anna', KEY, 'owner/name'], ['anna/progress', 'ghp_classic', 'fine-grained'], ['anna/progress', 'github_pat_wrong', 'does not accept'], ['anna/other', KEY, 'cannot open']]) { await connect(a, repo, key); await a.waitForSelector(`#connect-error:has-text("${text}")`); }
  gh.private = false; await connect(a); await a.waitForSelector('#connect-error:has-text("public")'); gh.private = true;
  assert.equal(await a.evaluate(() => localStorage.getItem('lid.sync')), null); assert.equal(gh.puts, 0);
  // Progress made before connecting is merged from both sides.
  await connect(a, 'https://github.com/anna/progress'); await a.waitForSelector('text=Last synced');
  await connect(b2); await b2.waitForSelector('text=Last synced'); assert.equal(await count(b2), 2);
  await syncNow(a); assert.equal(await count(a), 2); assert.ok(!gh.file.includes('github_pat'));
  step('sync: bad keys refused, both devices merged');
  // Both answer while offline, then come back.
  gh.down = true; await answer(a); await answer(b2); await answer(b2); assert.match(await syncNow(a), /safe on this device/);
  gh.down = false; await syncNow(a); await syncNow(b2); await syncNow(a);
  assert.equal(await count(a), 5); assert.deepEqual((await get(a)).events, (await get(b2)).events);
  const puts = gh.puts; await syncNow(a); await syncNow(b2); assert.equal(gh.puts, puts, 'nothing is written when nothing changed');
  // The other device writes between our read and our write.
  await answer(a); gh.beforePut = () => { const f = JSON.parse(gh.file); f.events.push([1, 'g300', 1]); gh.file = JSON.stringify(f); gh.sha++; };
  await syncNow(a); assert.equal(await count(a), 7); assert.equal(JSON.parse(gh.file).events.length, 7);
  step('sync: offline answers and simultaneous writes are kept');
  // Reopening the app syncs by itself.
  await b2.goto(U + '#/'); await b2.reload(); await b2.waitForFunction(() => JSON.parse(localStorage.getItem('lid.v2')).events.length === 7);
  // The key stays out of the backup.
  await b2.goto(U + '#/settings'); const [d] = await Promise.all([b2.waitForEvent('download'), b2.click('[data-do=export]')]); assert.ok(!readFileSync(await d.path(), 'utf8').includes('github_pat'));
  // An expired key and a damaged file stop the sync, and lose nothing.
  gh.status = 401; assert.match(await syncNow(a), /expired/); gh.status = 0;
  await a.goto(U + '#/'); gh.status = 401; await a.reload(); await a.waitForSelector('#notice:has-text("Sync stopped")'); gh.status = 0;
  const good = gh.file; gh.file = '{"v":2}'; assert.match(await syncNow(a), /could not be read/); assert.equal(gh.file, '{"v":2}'); assert.equal(await count(a), 7); gh.file = good;
  // Deleting progress reaches the other device.
  await syncNow(a); await a.click('[data-do=reset]'); await a.click('#ask [value=yes]'); await syncNow(a); await syncNow(b2); assert.equal(await count(b2), 0);
  await a.click('[data-do=disconnect]'); await a.click('#ask [value=yes]'); await a.waitForSelector('#connect'); assert.equal(await a.evaluate(() => localStorage.getItem('lid.sync')), null);
  assert.deepEqual([...a.errors, ...b2.errors], []); step('sync: reopening, backup without key, expired key, damaged file, delete, disconnect');
  await c1.close(); await c2.close();
}
async function upgrade() {
  const [c, p] = await open();
  await p.addInitScript(() => { if (!localStorage.getItem('lid.v1')) localStorage.setItem('lid.v1', JSON.stringify({ v: 1, answers: { g001: { n: 3, right: 1, streak: 1, missed: true, last: 1798400000000 }, g002: { n: 2, right: 2, streak: 2, missed: false, last: 1798400000000 } }, saved: ['g007'], exams: [{ ids: ['g001'], answers: { g001: 0 }, start: 1798390000000, end: 1798400000000, score: 1, passed: false }], run: { title: 'x', ids: ['g003', 'g004'], i: 1, answers: { g003: 0 } }, exam: null, days: {}, settings: { showEn: true, testDate: '2027-01-24' } })); });
  await p.goto(U); assert.match(await p.textContent('[data-do=mistakes]'), /1 to review/); assert.match(await p.textContent('[data-do=savedset]'), /1 question/);
  assert.match(await p.textContent('.sign'), /Resume x, 2 of 2/); assert.equal((await get(p)).events.length, 5); assert.ok((await get(p)).settings.showEn);
  await p.goto(U + '#/exam'); await p.waitForSelector('text=1 of 1');
  assert.deepEqual(p.errors, []); step('progress from the first version is carried over'); await c.close();
}
async function update() {
  const [c, p] = await open(), f = new URL('../dist/sw.js', import.meta.url), old = readFileSync(f, 'utf8');
  await p.goto(U); await p.waitForSelector('text=works without internet'); await p.reload();
  try {
    writeFileSync(f, old.replace(/VERSION = '/, "VERSION = 'next"));
    await p.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await p.evaluate(() => { window.old = true; });
    await p.click('text=Update now'); await p.waitForFunction(() => !window.old && document.querySelector('.sign')); await p.waitForFunction(async () => (await caches.keys()).join().includes('next') && (await caches.keys()).length === 1);
  } finally { writeFileSync(f, old); }
  step('update offered and applied'); await c.close();
}
try { await Promise.all([practice(), exam(), layout(), backup(), sync(), upgrade()]); await offline(); await update(); console.log('all passed'); } catch (e) { console.error(e); process.exitCode = 1; } finally { await b.close(); server.close(); server.closeAllConnections(); }
