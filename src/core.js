// Pure logic: no DOM, no storage. Covered by test/core.test.mjs.
export const EXAM = { general: 30, berlin: 3, minutes: 60, pass: 17 };
export const SOLID_STREAK = 2; // right answers in a row before a question counts as known
const DAY = 86400000;

// What is stored and synced is a log: one event [time, question id, 1 or 0] per answer. Logs from two
// devices merge by union, so nothing is overwritten. `answers`, `days` and `saved` are derived from it.
export function emptyState() {
  return {
    v: 2,
    epoch: 0, // time of the last "Delete progress"; a newer epoch replaces everything older
    events: [], marks: {}, exams: [], testDate: [0, '2027-01-24'], // marks: id -> [time, 1 saved or 0 removed]
    run: null, exam: null, settings: { showEn: false }, // these stay on the device
    answers: {}, days: {}, saved: [],
  };
}

export function shuffle(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const localDay = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function apply(state, [t, id, ok]) {
  const a = state.answers[id] ??= { n: 0, right: 0, streak: 0, missed: false, last: 0 };
  a.n++;
  if (ok) { a.right++; a.streak++; } else { a.streak = 0; a.missed = true; }
  if (a.streak >= SOLID_STREAK) a.missed = false;
  a.last = t;
  const day = localDay(t);
  state.days[day] = (state.days[day] ?? 0) + 1;
}

export function record(state, id, correct, now) {
  const e = [now, id, correct ? 1 : 0];
  state.events.push(e);
  apply(state, e);
}

export function mark(state, id, on, now) {
  state.marks[id] = [now, on ? 1 : 0];
  derive(state);
}

const byTime = (a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] - b[2]);

export function derive(state) {
  state.events.sort(byTime);
  state.answers = {}; state.days = {};
  for (const e of state.events) apply(state, e);
  state.saved = Object.entries(state.marks).filter(([, m]) => m[1]).sort((a, b) => a[1][0] - b[1][0]).map(([id]) => id);
  return state;
}

// The part of the state that belongs to the person rather than the device, in a fixed order so that
// equal progress always gives equal JSON.
export function progressOf(state) {
  return {
    v: 2, epoch: state.epoch, testDate: state.testDate,
    marks: Object.fromEntries(Object.entries(state.marks).sort(([a], [b]) => (a < b ? -1 : 1))),
    exams: [...state.exams].sort((a, b) => b.start - a.start),
    events: [...state.events].sort(byTime),
  };
}

// Merges `other` into `state`. Order does not matter and repeating it changes nothing.
export function merge(state, other) {
  const epoch = Math.max(state.epoch, other.epoch);
  // From a side that has not seen the latest deletion, only what happened after it counts.
  const live = (x, t) => x.epoch === epoch || t > epoch;
  const events = new Map(), marks = {}, exams = new Map();
  for (const x of [state, other]) {
    for (const e of x.events) if (live(x, e[0])) events.set(e.join(), e);
    for (const [id, m] of Object.entries(x.marks)) if (live(x, m[0]) && (!marks[id] || m[0] > marks[id][0] || (m[0] === marks[id][0] && m[1] > marks[id][1]))) marks[id] = m;
    for (const e of x.exams) if (live(x, e.end)) exams.set(e.start, e);
  }
  const [a, b] = [state.testDate, other.testDate];
  state.testDate = b[0] > a[0] || (b[0] === a[0] && b[1] > a[1]) ? b : a;
  state.epoch = epoch;
  state.events = [...events.values()];
  state.marks = marks;
  state.exams = [...exams.values()].sort((x, y) => y.start - x.start).slice(0, 50);
  return derive(state);
}

export function clearProgress(state, now) {
  return derive(Object.assign(state, { epoch: now, events: [], marks: {}, exams: [], run: null, exam: null }));
}

// new: never answered. review: got it wrong and not yet right twice in a row since.
// once: right, but only once. known: right twice in a row.
export function status(state, id) {
  const a = state.answers[id];
  if (!a) return 'new';
  if (a.missed) return 'review';
  return a.streak >= SOLID_STREAK ? 'known' : 'once';
}

export function counts(state, questions) {
  const c = { new: 0, review: 0, once: 0, known: 0 };
  for (const q of questions) c[status(state, q.id)]++;
  return c;
}

// A mixed session: mistakes first, then a few to confirm, then new ones, topped up with the oldest.
export function nextSession(state, questions, size = 20, rnd = Math.random) {
  const by = { new: [], review: [], once: [], known: [] };
  for (const q of questions) by[status(state, q.id)].push(q.id);
  const oldest = (l) => l.sort((a, b) => state.answers[a].last - state.answers[b].last);
  oldest(by.review); oldest(by.once); oldest(by.known);
  const pick = [...by.review.splice(0, Math.floor(size * 0.4)), ...by.once.splice(0, Math.floor(size * 0.2))];
  for (const pool of [by.new, by.review, by.once, by.known]) pick.push(...pool.splice(0, size - pick.length));
  return shuffle(pick, rnd);
}

export function drawExam(questions, now, rnd = Math.random) {
  const take = (scope, n) => shuffle(questions.filter((q) => q.scope === scope), rnd).slice(0, n).map((q) => q.id);
  return {
    ids: [...take('general', EXAM.general), ...take('berlin', EXAM.berlin)],
    answers: {}, flags: [], i: 0, start: now, deadline: now + EXAM.minutes * 60000,
  };
}

// Closes the running exam, adds it to the history and feeds the answers into progress.
// An unanswered question counts as wrong in the score but is not recorded as an attempt.
export function finishExam(state, byId, now) {
  const e = state.exam;
  if (!e) return null;
  const end = Math.min(now, e.deadline);
  let score = 0;
  for (const id of e.ids) {
    if (e.answers[id] === undefined) continue;
    const ok = byId.get(id)?.answer === e.answers[id];
    if (ok) score++;
    record(state, id, ok, end);
  }
  const result = { ids: e.ids, answers: e.answers, start: e.start, end, score, passed: score >= EXAM.pass };
  state.exams.unshift(result);
  state.exams.length = Math.min(state.exams.length, 50);
  state.exam = null;
  derive(state); // a late hand-in is dated at the deadline, which can be before newer answers
  return result;
}

export function daysUntil(dateStr, now) {
  if (!/^\d{4}-\d\d-\d\d$/.test(dateStr ?? '')) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(now);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / DAY);
}

export const fold = (s) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');

export function search(questions, term) {
  const words = fold(term).split(/\s+/).filter(Boolean);
  if (!words.length) return questions;
  return questions.filter((q) => {
    const text = fold([q.number, q.question.de, q.question.en, ...q.options.flatMap((o) => [o.de, o.en])].join(' '));
    return words.every((w) => text.includes(w));
  });
}

const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const isId = (x) => typeof x === 'string' && /^(g\d{3}|be\d{2})$/.test(x);
const isTime = (x) => Number.isSafeInteger(x) && x >= 0;
const isDate = (x) => x === '' || (typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x));
const isExam = (e) => obj(e) && isTime(e.start) && isTime(e.end) && Number.isInteger(e.score) && Array.isArray(e.ids) && e.ids.every(isId)
  && obj(e.answers) && Object.entries(e.answers).every(([id, a]) => isId(id) && [0, 1, 2, 3].includes(a));
const cleanExam = (e) => ({ ids: e.ids, answers: e.answers, start: e.start, end: e.end, score: e.score, passed: e.score >= EXAM.pass });

// Version 1 kept totals per question instead of a log. This writes a log that replays to the same totals.
function fromTotals(data) {
  const s = emptyState();
  for (const [id, a] of Object.entries(data.answers)) {
    if (!isId(id) || !obj(a) || !['n', 'right', 'streak', 'last'].every((k) => isTime(a[k])) || a.n > 10000 || a.right > a.n || a.streak > a.right) return null;
    const oks = [...Array(a.right - a.streak).fill(1), ...Array(a.n - a.right).fill(0), ...Array(a.streak).fill(1)];
    oks.forEach((ok, i) => s.events.push([Math.max(0, a.last - (oks.length - 1 - i)), id, ok]));
  }
  if (Array.isArray(data.saved)) data.saved.filter(isId).forEach((id, i) => { s.marks[id] = [i + 1, 1]; });
  s.exams = data.exams;
  if (isDate(data.settings?.testDate) && data.settings.testDate !== s.testDate[1]) s.testDate = [1, data.settings.testDate];
  return s;
}

// Reads progress from a backup, from the sync repository or from version 1 of the app.
// Returns a clean state, or null if the content is not ours.
export function readProgress(data) {
  if (!obj(data) || !Array.isArray(data.exams) || !data.exams.every(isExam)) return null;
  let s;
  if (data.v === 1 && obj(data.answers)) s = fromTotals(data);
  else if (data.v === 2 && isTime(data.epoch) && Array.isArray(data.events) && obj(data.marks) && Array.isArray(data.testDate)) {
    if (!data.events.every((e) => Array.isArray(e) && e.length === 3 && isTime(e[0]) && isId(e[1]) && (e[2] === 0 || e[2] === 1))) return null;
    if (!Object.entries(data.marks).every(([id, m]) => isId(id) && Array.isArray(m) && isTime(m[0]) && (m[1] === 0 || m[1] === 1))) return null;
    if (!isTime(data.testDate[0]) || !isDate(data.testDate[1])) return null;
    s = Object.assign(emptyState(), { epoch: data.epoch, events: data.events, marks: data.marks, testDate: [data.testDate[0], data.testDate[1]], exams: data.exams });
  }
  if (!s) return null;
  s.exams = s.exams.map(cleanExam);
  return derive(s);
}
