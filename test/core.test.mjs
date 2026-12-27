import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAM, daysUntil, drawExam, emptyState, finishExam, nextSession, readBackup, record, search, status } from '../src/core.js';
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
test('backup round trip, and foreign files are refused', () => {
  const s = emptyState(); record(s, 'g001', true, T); s.exam = drawExam(qs, T); finishExam(s, byId, T);
  assert.deepEqual(readBackup(JSON.parse(JSON.stringify(s))).answers, s.answers);
  for (const x of [null, [], {}, { v: 1, answers: { a: 1 }, exams: [] }, { v: 1, answers: {}, exams: [{}] }]) assert.equal(readBackup(x), null);
});
