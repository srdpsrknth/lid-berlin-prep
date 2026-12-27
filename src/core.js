// Pure logic: no DOM, no storage. Covered by test/core.test.mjs.
export const EXAM = { general: 30, berlin: 3, minutes: 60, pass: 17 };
export const SOLID_STREAK = 2; // right answers in a row before a question counts as known
const DAY = 86400000;

export function emptyState() {
  return { v: 1, answers: {}, saved: [], exams: [], run: null, exam: null, days: {}, settings: { showEn: false, testDate: '2027-01-24' } };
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

export function record(state, id, correct, now) {
  const a = state.answers[id] ?? { n: 0, right: 0, streak: 0, missed: false, last: 0 };
  a.n++;
  if (correct) { a.right++; a.streak++; } else { a.streak = 0; a.missed = true; }
  if (a.streak >= SOLID_STREAK) a.missed = false;
  a.last = now;
  state.answers[id] = a;
  const day = localDay(now);
  state.days[day] = (state.days[day] ?? 0) + 1;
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
// Accepts a backup file's content; returns a clean state or null if it is not one of ours.
export function readBackup(data) {
  if (!obj(data) || data.v !== 1 || !obj(data.answers) || !Array.isArray(data.exams)) return null;
  const base = emptyState();
  for (const [id, a] of Object.entries(data.answers)) {
    if (!obj(a) || !['n', 'right', 'streak', 'last'].every((k) => Number.isFinite(a[k]))) return null;
    base.answers[id] = { n: a.n, right: a.right, streak: a.streak, last: a.last, missed: !!a.missed };
  }
  if (!data.exams.every((e) => obj(e) && Array.isArray(e.ids) && obj(e.answers) && ['start', 'end', 'score'].every((k) => Number.isFinite(e[k])))) return null;
  base.exams = data.exams;
  if (Array.isArray(data.saved)) base.saved = data.saved.filter((x) => typeof x === 'string');
  if (obj(data.days)) base.days = data.days;
  if (obj(data.settings)) {
    base.settings.showEn = !!data.settings.showEn;
    if (typeof data.settings.testDate === 'string') base.settings.testDate = data.settings.testDate;
  }
  return base;
}
