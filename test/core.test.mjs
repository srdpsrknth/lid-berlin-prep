import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAM, clearProgress, daysUntil, drawExam, emptyState, finishExam, mark, merge, nextSession, progressOf, readProgress, record, search, status } from '../src/core.js';
import { placeholders } from '../scripts/placeholders.mjs';

const qs = placeholders(), byId = new Map(qs.map((q) => [q.id, q])), T = Date.UTC(2026, 11, 28, 12);

test('exam draws 30 general and 3 Berlin questions without repeats, 60 minutes', () => {
  for (let k = 0; k < 200; k++) {
    const e = drawExam(qs, T);
    assert.equal(new Set(e.ids).size, 33);
    assert.equal(e.ids.filter((id) => byId.get(id).scope === 'berlin').length, 3);
    assert.equal(e.deadline - e.start, 3600000);
  }
});
test('17 right passes, 16 does not, blanks count as wrong', () => {
  for (const right of [0, 16, 17, 33]) {
    const s = emptyState();
    s.exam = drawExam(qs, T);
    s.exam.ids.slice(0, right).forEach((id) => { s.exam.answers[id] = byId.get(id).answer; });
    const r = finishExam(s, byId, T + 1000);
    assert.equal(r.score, right);
    assert.equal(r.passed, right >= EXAM.pass);
    assert.equal(s.exam, null);
    assert.equal(Object.keys(s.answers).length, right);
  }
});
test('a late hand-in ends at the deadline', () => {
  const s = emptyState(); s.exam = drawExam(qs, T);
  assert.equal(finishExam(s, byId, T + 9e6).end, T + 3600000);
});
test('a mistake stays until it is right twice in a row', () => {
  const s = emptyState(), id = 'g001', seen = [];
  assert.equal(status(s, id), 'new');
  for (const ok of [true, false, true, false, true, true]) { record(s, id, ok, T); seen.push(status(s, id)); }
  assert.deepEqual(seen, ['once', 'review', 'review', 'review', 'review', 'known']);
});
test('a session has 20 distinct questions at every stage, and includes mistakes', () => {
  const s = emptyState();
  for (let k = 0; k < 40; k++) {
    const ids = nextSession(s, qs);
    assert.equal(new Set(ids).size, 20);
    const due = qs.filter((q) => status(s, q.id) === 'review').length;
    assert.ok(ids.filter((id) => status(s, id) === 'review').length >= Math.min(8, due));
    ids.forEach((id, i) => record(s, id, i % 5 !== 0, T + k));
  }
  assert.ok(Object.keys(s.answers).length === 310, 'every question is reached');
});
test('days until the test', () => {
  assert.equal(daysUntil('2027-01-24', new Date(2026, 11, 27, 23, 30)), 28);
  assert.equal(daysUntil('', T), null);
});
test('search ignores accents and matches all words', () => {
  assert.equal(search(qs, 'ANTWORTMOGLICHKEIT').length, 310);
  assert.equal(search(qs, 'platzhalterfrage 310:').length, 1);
});
const copy = (x) => JSON.parse(JSON.stringify(x));
const json = (s) => JSON.stringify(progressOf(s));
const clone = (s) => readProgress(copy(progressOf(s)));

test('backup round trip, and foreign files are refused', () => {
  const s = emptyState(); record(s, 'g001', true, T); s.exam = drawExam(qs, T); finishExam(s, byId, T);
  assert.deepEqual(clone(s).answers, s.answers);
  const v2 = copy(progressOf(s));
  for (const x of [null, [], {}, { v: 1, answers: { g001: 1 }, exams: [] }, { v: 1, answers: {}, exams: [{}] }, { ...v2, events: [[1, '<b>', 1]] }, { ...v2, testDate: [0, '"><img>'] }, { ...v2, v: 3 }]) assert.equal(readProgress(x), null);
});
test('progress from version 1 keeps every total and status', () => {
  // Totals as version 1 counted them, for random answer histories.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const old = { v: 1, answers: {}, saved: ['g005', 'be02'], exams: [], days: {}, settings: { testDate: '2027-01-22' } };
  for (const q of qs) {
    const a = { n: 0, right: 0, streak: 0, missed: false, last: 0 };
    for (let k = Math.floor(rnd() * 9); k > 0; k--) { a.n++; if (rnd() < 0.6) { a.right++; a.streak++; } else { a.streak = 0; a.missed = true; } if (a.streak >= 2) a.missed = false; a.last = T + a.n * 1000; }
    if (a.n) old.answers[q.id] = a;
  }
  const s = readProgress(copy(old));
  assert.deepEqual(s.answers, old.answers); assert.deepEqual(s.saved, old.saved); assert.equal(s.testDate[1], '2027-01-22');
  assert.equal(json(readProgress(copy(old))), json(s), 'two devices with the same old progress do not double it');
});
test('two devices merge without losing or doubling anything, in any order', () => {
  const a = emptyState(); record(a, 'g001', false, T); mark(a, 'g009', true, T);
  const b = clone(a);
  record(a, 'g001', true, T + 10); record(a, 'g002', true, T + 30); mark(a, 'g009', false, T + 5); a.testDate = [T + 1, '2027-01-20'];
  record(b, 'g001', true, T + 20); record(b, 'g003', false, T + 40); mark(b, 'g010', true, T + 6); b.testDate = [T + 2, '2027-01-25'];
  b.exam = drawExam(qs, T + 50); finishExam(b, byId, T + 60);
  const ab = merge(clone(a), b), ba = merge(clone(b), a);
  assert.equal(json(ab), json(ba)); assert.equal(json(merge(clone(ab), a)), json(ab));
  assert.equal(status(ab, 'g001'), 'known'); assert.equal(ab.answers.g001.n, 3);
  assert.deepEqual(ab.saved, ['g010']); assert.equal(ab.exams.length, 1); assert.equal(ab.testDate[1], '2027-01-25');
});
test('deleting progress reaches the other device, but keeps what it did afterwards', () => {
  const a = emptyState(); record(a, 'g001', true, T); const b = clone(a);
  record(b, 'g002', true, T + 5); clearProgress(a, T + 10); record(b, 'g003', true, T + 20);
  for (const s of [merge(clone(a), b), merge(clone(b), a)]) assert.deepEqual(Object.keys(s.answers), ['g003']);
});
