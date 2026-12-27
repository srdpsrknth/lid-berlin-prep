import {
  EXAM, emptyState, record, status, counts, nextSession, drawExam, finishExam, daysUntil, localDay, search, readBackup, shuffle,
} from './core.js';

const KEY = 'lid.v1';
const app = document.getElementById('app');
const live = document.getElementById('live');
const notice = document.getElementById('notice');
const LETTERS = 'ABCD';
const LINES = ['#7D5CA0', '#3F7FB0', '#C2620E', '#7E5330', '#16683D', '#224F86', '#A8456B', '#5B6B7A'];
const ICONS = {
  learn: 'M4 6h5a3 3 0 0 1 3 3v10a3 3 0 0 0-3-3H4zM20 6h-5a3 3 0 0 0-3 3v10a3 3 0 0 1 3-3h5z',
  exam: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l3 2M9 2h6',
  questions: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
};
const LABEL = { new: 'New', review: 'To review', once: 'Right once', known: 'Known' };

let questions = [];
let byId = new Map();
let state = load();
let offlineReady = false;
let installPrompt = null;
const list = { term: '', status: 'all', topic: 'all' };
const revealed = new Set(); // answers shown without answering, this session only

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const date = (t, o = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('en-GB', o);
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const route = () => location.hash.replace(/^#\/?/, '');

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.v === 1) { const e = emptyState(); return { ...e, ...s, settings: { ...e.settings, ...s.settings } }; }
  } catch { /* unreadable or blocked storage: start fresh, save() reports it */ }
  return emptyState();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {
    showNotice('Progress cannot be saved in this browser. Turn off private browsing or free up storage.');
  }
}
function showNotice(text, label, action) {
  notice.innerHTML = `<p>${esc(text)}</p>${label ? `<button class="btn small">${esc(label)}</button>` : ''}<button class="link">Dismiss</button>`;
  notice.hidden = false;
  const [first, last] = [notice.querySelector('.btn'), notice.querySelector('.link')];
  if (first) first.onclick = action;
  last.onclick = () => { notice.hidden = true; };
}

/* ---------- shared pieces ---------- */

const showEn = () => (route() === 'exam/run' && state.exam ? !!state.exam.en : state.settings.showEn);
const enSwitch = () => `<button class="switch" role="switch" aria-checked="${showEn()}" data-do="en" id="en-switch"><span class="track" aria-hidden="true"></span>English</button>`;

function tr(text) {
  return showEn() && text ? `<span class="en" lang="en">${esc(text)}</span>` : '';
}

const where = (q) => (q.scope === 'berlin' ? `Berlin question ${q.number > 300 ? q.number - 300 : q.number}` : `Question ${q.number}`);

const ext = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;

function explanation(q) {
  const e = q.explanation;
  if (!e?.de && !e?.en) return '';
  const de = e.de && `<p lang="de">${esc(e.de)}</p>`;
  const en = e.en && (showEn() || !e.de) && `<p lang="en" class="${e.de ? 'en' : ''}">${esc(e.en)}</p>`;
  return `<section class="why"><h2>Why</h2>${de || ''}${en || ''}${q.explanationSource ? `<p class="source">Source: ${esc(q.explanationSource)}. <a href="#/about">Credits</a></p>` : ''}${q.explanationSources?.length ? `<ul class="links">${q.explanationSources.map((s) => `<li>${ext(s.url, s.name)}</li>`).join('')}</ul>` : ''}</section>`;
}

// mode "pick": choosing without feedback (exam). mode "show": right and wrong are visible.
function questionCard(q, { chosen, mode, act }) {
  const noEn = showEn() && !q.question.en;
  const opts = q.options.map((o, i) => {
    let cls = '', note = '';
    if (mode === 'show') {
      if (i === q.answer) { cls = 'right'; note = chosen === i ? 'Your answer, correct' : 'Correct answer'; }
      else if (i === chosen) { cls = 'wrong'; note = 'Your answer'; }
      else cls = 'rest';
    } else if (i === chosen) cls = 'chosen';
    const body = `<span class="letter" aria-hidden="true">${LETTERS[i]}</span><span class="words"><span lang="de">${esc(o.de)}</span>${tr(o.en)}${note ? `<span class="note">${note}</span>` : ''}</span>`;
    if (mode === 'show') return `<li><div class="opt ${cls}">${body}</div></li>`;
    return `<li><button class="opt ${cls}" id="opt-${i}" data-do="${act}" data-i="${i}" aria-pressed="${i === chosen}">${body}</button></li>`;
  }).join('');
  const img = q.image && !q.image.src ? `<p class="nophoto">The photo for this question is left out of this public version. It shows: <span lang="de">${esc(q.image.alt?.de)}</span>${tr(q.image.alt?.en)}</p>`
    : q.image ? `<figure><img src="${esc(q.image.src.startsWith('data:') ? q.image.src : 'data/' + q.image.src)}" alt="${esc(q.image.alt?.de || 'Bild zur Frage')}" lang="de"></figure>` : '';
  const saved = state.saved.includes(q.id);
  return `<article class="question">
    <div class="qmeta"><span>${where(q)}</span><button class="link" id="save" data-do="save" data-id="${q.id}" aria-pressed="${saved}">${saved ? 'Saved' : 'Save'}</button></div>
    <h1 class="qtext" tabindex="-1"><span lang="de">${esc(q.question.de)}</span>${tr(q.question.en)}</h1>
    ${noEn ? '<p class="hint">The translation of this question has not been added yet.</p>' : ''}
    ${img}<ol class="opts">${opts}</ol>
    ${mode === 'show' ? explanation(q) : ''}
  </article>`;
}

function topics() {
  const m = new Map();
  for (const q of questions) {
    const t = q.scope === 'berlin' ? 'Berlin' : q.topic || 'General';
    if (!m.has(t)) m.set(t, []);
    m.get(t).push(q);
  }
  return [...m].sort((a, b) => (a[0] === 'Berlin') - (b[0] === 'Berlin'));
}

function shell(tab, body) {
  const item = (id, href, text) => `<a href="${href}" ${tab === id ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[id]}"/></svg><span>${text}</span></a>`;
  return `<header class="top"><a class="brand" href="#/">Leben in Deutschland</a>
    <nav aria-label="Main">${item('learn', '#/', 'Learn')}${item('exam', '#/exam', 'Mock exam')}${item('questions', '#/questions', 'Questions')}${item('settings', '#/settings', 'Settings')}</nav></header>
    <main>${body}</main>`;
}

const focusShell = (closeTo, middle, body, bar, tone = '') => `<header class="top focus"><a class="close" href="${closeTo}">Close</a>${middle}${enSwitch()}</header><main class="narrow">${body}</main><div class="bar ${tone}"><div>${bar}</div></div>`;

/* ---------- screens ---------- */

function learn() {
  const c = counts(state, questions);
  const now = Date.now();
  const days = daysUntil(state.settings.testDate, now);
  const today = state.days[localDay(now)] ?? 0;
  let head = 'Set your test date', sub = 'Add it in Settings to get a daily target.';
  if (days !== null) {
    head = days > 1 ? `${days} days to your test` : days === 1 ? 'Your test is tomorrow' : days === 0 ? 'Your test is today' : 'Your test date has passed';
    if (days > 0 && c.new) sub = `${plural(Math.ceil(c.new / days), 'new question')} a day covers the whole catalogue in time.`;
    else if (c.review) sub = `You have seen every question. ${plural(c.review, 'mistake')} left to clear.`;
    else sub = c.new ? `${plural(c.new, 'question')} still unseen.` : 'You have seen every question and cleared your mistakes.';
  }
  const run = state.run && state.run.i < state.run.ids.length ? state.run : null;
  const lines = topics().map(([name, qs], n) => {
    const k = counts(state, qs);
    const pct = (x) => (x / qs.length) * 100;
    return `<li><button class="line" data-do="topic" data-topic="${esc(name)}" style="--line:${LINES[n % LINES.length]}">
      <span class="line-name">${esc(name)}</span><span class="line-count">${k.known} of ${qs.length} known</span>
      <span class="track" aria-hidden="true"><i class="known" style="width:${pct(k.known)}%"></i><i class="once" style="width:${pct(k.once)}%"></i><i class="review" style="width:${pct(k.review)}%"></i></span></button></li>`;
  }).join('');
  return shell('learn', `
    ${state.exam ? '<p class="callout"><span>A mock exam is running.</span> <a class="btn small" href="#/exam/run">Return to exam</a></p>' : ''}
    <section class="sign"><h1>${head}</h1><p>${sub}</p>
      <div class="actions"><button class="btn go" data-do="next">Practise 20 questions</button>
      ${run ? `<a class="btn onsign" href="#/run">Resume ${esc(run.title)}, ${run.i + 1} of ${run.ids.length}</a>` : ''}</div>
      <p class="today">${today ? `${plural(today, 'answer')} today` : 'No answers yet today'}</p></section>
    <section class="sets">
      <button class="set" data-do="mistakes" ${c.review ? '' : 'disabled'}><b>Mistakes</b><span>${c.review ? `${c.review} to review` : 'None right now'}</span></button>
      <button class="set" data-do="savedset" ${state.saved.length ? '' : 'disabled'}><b>Saved</b><span>${state.saved.length ? plural(state.saved.length, 'question') : 'Tap Save on a question'}</span></button>
      <button class="set" data-do="all"><b>All in order</b><span>${questions.length} questions</span></button>
    </section>
    <section><h2>Topics</h2><ul class="lines">${lines}</ul>
      <p class="legend"><span class="k known">Known: right twice in a row</span><span class="k once">Right once</span><span class="k review">To review</span></p></section>
    ${installHint()}`);
}

const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function installHint() {
  if (standalone() || !('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return '';
  const ready = offlineReady ? 'Everything is stored on this device, so the app works without internet.' : 'Storing the app on this device for offline use.';
  const how = installPrompt ? '<button class="btn small" data-do="install">Install app</button>'
    : /iPhone|iPad/.test(navigator.userAgent) ? '<p>To install it: open the Share menu in Safari and choose Add to Home Screen.</p>' : '';
  return `<section class="install"><p>${ready}</p>${how}</section>`;
}

function stops(run) {
  if (run.ids.length > 40) return `<div class="progress" role="img" aria-label="Question ${run.i + 1} of ${run.ids.length}"><i style="width:${((run.i + 1) / run.ids.length) * 100}%"></i></div>`;
  return `<div class="stops" role="img" aria-label="Question ${run.i + 1} of ${run.ids.length}">${run.ids.map((id, i) => {
    const a = run.answers[id];
    const cls = a === undefined ? '' : a === byId.get(id).answer ? 'right' : 'wrong';
    return `<i class="${cls} ${i === run.i ? 'here' : ''}"></i>`;
  }).join('')}</div>`;
}

function runScreen() {
  const run = state.run;
  if (!run) return go('#/');
  if (run.i >= run.ids.length) return runDone(run);
  const q = byId.get(run.ids[run.i]);
  const chosen = run.answers[q.id];
  const shown = chosen !== undefined || revealed.has(q.id);
  const last = run.i === run.ids.length - 1;
  return focusShell('#/', `<span class="where">${run.i + 1} of ${run.ids.length}</span>`,
    stops(run) + questionCard(q, { chosen, mode: shown ? 'show' : 'pick', act: 'answer' }),
    `${chosen === undefined ? '' : `<p class="verdict">${chosen === q.answer ? 'Correct' : `Not right. The answer is ${LETTERS[q.answer]}.`}</p>`}<button class="btn" data-do="back" ${run.i ? '' : 'disabled'}>Back</button>
     ${shown ? (q.explanation ? '<button class="btn" data-do="why">Why?</button>' : '') : '<button class="btn" data-do="reveal">Show answer</button>'}
     <button class="btn ${shown ? 'go' : ''}" id="next" data-do="forward">${last ? 'Finish' : shown ? 'Next' : 'Skip'}</button>`,
    chosen === undefined ? '' : chosen === q.answer ? 'right' : 'wrong');
}

function runDone(run) {
  const answered = run.ids.filter((id) => run.answers[id] !== undefined);
  const wrong = answered.filter((id) => run.answers[id] !== byId.get(id).answer);
  const head = answered.length ? `${answered.length - wrong.length} of ${answered.length} right` : 'No questions answered';
  return shell('learn', `<section class="sign"><h1 tabindex="-1">${head}</h1>
    <p>${wrong.length ? 'The ones you missed are in Mistakes until you get them right twice in a row.' : answered.length ? 'Nothing missed this time.' : 'Pick a set to start again.'}</p>
    <div class="actions">${wrong.length ? `<button class="btn go" data-do="redo">Practise the ${wrong.length} you missed</button>` : ''}
    <button class="btn ${wrong.length ? 'onsign' : 'go'}" data-do="next">Practise 20 more</button></div></section>
    ${wrong.length ? `<h2>Missed</h2>${reviewList(wrong, run.answers)}` : ''}`);
}

const reviewList = (ids, answers) => `<div class="review">${ids.map((id) => questionCard(byId.get(id), { chosen: answers[id], mode: 'show' })).join('')}</div>`;

function examHome() {
  const rows = state.exams.map((e) => `<li><a href="#/exam/result/${e.start}"><span>${date(e.start, { weekday: 'short', day: 'numeric', month: 'short' })}</span><b>${e.score} of ${e.ids.length}</b><span class="tag ${e.passed ? 'right' : 'wrong'}">${e.passed ? 'Passed' : 'Not passed'}</span></a></li>`).join('');
  return shell('exam', `<section class="sign"><h1>Mock exam</h1>
    <p>${EXAM.general + EXAM.berlin} questions in ${EXAM.minutes} minutes: ${EXAM.general} general and ${EXAM.berlin} about Berlin. You pass with ${EXAM.pass} right answers. As in the real test, you see the result only at the end.</p>
    <div class="actions">${state.exam ? '<a class="btn go" href="#/exam/run">Return to exam</a>' : '<button class="btn go" data-do="examstart">Start exam</button>'}</div></section>
    <section><h2>Your results</h2>${rows ? `<ul class="results">${rows}</ul>` : '<p class="hint">Your scores appear here after your first mock exam.</p>'}</section>`);
}

const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function examScreen() {
  const e = state.exam;
  if (!e) return go('#/exam');
  const q = byId.get(e.ids[e.i]);
  const last = e.i === e.ids.length - 1;
  const flagged = e.flags.includes(q.id);
  const grid = e.ids.map((id, i) => `<button data-do="jump" data-i="${i}" id="jump-${i}" class="${e.answers[id] !== undefined ? 'done' : ''} ${e.flags.includes(id) ? 'flag' : ''}" ${i === e.i ? 'aria-current="true"' : ''} aria-label="Question ${i + 1}${e.answers[id] !== undefined ? ', answered' : ''}${e.flags.includes(id) ? ', marked' : ''}">${i + 1}</button>`).join('');
  return focusShell('#/exam', `<span class="where"><span id="clock" role="timer">${clock(e.deadline - Date.now())}</span></span>`,
    `<p class="exam-pos">${e.i + 1} of ${e.ids.length}, ${Object.keys(e.answers).length} answered</p>` + questionCard(q, { chosen: e.answers[q.id], mode: 'pick', act: 'examanswer' })
    + `<div class="grid" role="group" aria-label="Go to question">${grid}</div><button class="btn wide" data-do="handin">Hand in exam</button>`,
    `<button class="btn" data-do="examback" ${e.i ? '' : 'disabled'}>Back</button>
     <button class="btn" id="flag" data-do="flag" aria-pressed="${flagged}">${flagged ? 'Marked' : 'Mark'}</button>
     ${last ? '<button class="btn go" data-do="handin">Hand in exam</button>' : '<button class="btn go" id="next" data-do="examnext">Next</button>'}`);
}

function examResult(start) {
  const e = state.exams.find((x) => String(x.start) === start);
  if (!e) return go('#/exam');
  const wrong = e.ids.filter((id) => byId.has(id) && e.answers[id] !== byId.get(id).answer);
  const blank = wrong.filter((id) => e.answers[id] === undefined).length;
  const berlin = e.ids.filter((id) => byId.get(id)?.scope === 'berlin');
  const berlinRight = berlin.filter((id) => e.answers[id] === byId.get(id).answer).length;
  return shell('exam', `<section class="sign"><h1 tabindex="-1">${e.passed ? 'Passed' : 'Not passed'}, ${e.score} of ${e.ids.length}</h1>
    <p>You needed ${EXAM.pass}. ${berlinRight} of ${berlin.length} Berlin questions right. Time used: ${clock(e.end - e.start)}.${blank ? ` ${plural(blank, 'question')} left blank.` : ''}</p>
    <div class="actions">${wrong.length ? `<button class="btn go" data-do="examredo" data-start="${e.start}">Practise the ${wrong.length} you missed</button>` : ''}<a class="btn onsign" href="#/exam">All results</a></div></section>
    ${wrong.length ? `<div class="heading-row"><h2>Missed</h2>${enSwitch()}</div>${reviewList(wrong, e.answers)}` : '<p>Every answer was right.</p>'}`);
}

function filtered() {
  let qs = search(questions, list.term);
  if (list.status === 'saved') qs = qs.filter((q) => state.saved.includes(q.id));
  else if (list.status !== 'all') qs = qs.filter((q) => status(state, q.id) === list.status);
  if (list.topic !== 'all') { const ids = new Set((topics().find(([t]) => t === list.topic)?.[1] ?? []).map((q) => q.id)); qs = qs.filter((q) => ids.has(q.id)); }
  return qs;
}
function rows() {
  const qs = filtered();
  if (!qs.length) return '<p class="hint">No questions match. <button class="link" data-do="clear">Clear filters</button></p>';
  return `<p class="hint">${plural(qs.length, 'question')}</p><ul class="rows">${qs.map((q) => {
    const s = status(state, q.id);
    return `<li><button data-do="open" data-id="${q.id}"><span class="num">${q.scope === 'berlin' ? 'B' : ''}${q.scope === 'berlin' && q.number > 300 ? q.number - 300 : q.number}</span><span class="words"><span lang="de">${esc(q.question.de)}</span>${tr(q.question.en)}</span><span class="k ${s}">${LABEL[s]}</span></button></li>`;
  }).join('')}</ul>`;
}
function questionsScreen() {
  const opt = (v, t, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(t)}</option>`;
  return shell('questions', `<div class="heading-row"><h1>Questions</h1>${enSwitch()}</div>
    <div class="filters"><label>Search<input type="search" id="term" value="${esc(list.term)}" autocomplete="off"></label>
    <label>Show<select id="f-status">${opt('all', 'All', list.status)}${Object.entries(LABEL).map(([k, v]) => opt(k, v, list.status)).join('')}${opt('saved', 'Saved', list.status)}</select></label>
    <label>Topic<select id="f-topic">${opt('all', 'All topics', list.topic)}${topics().map(([t]) => opt(t, t, list.topic)).join('')}</select></label></div>
    <div id="rows">${rows()}</div>`);
}

function settings() {
  return shell('settings', `<h1>Settings</h1>
    <section class="field"><label for="testdate">Test date</label><input type="date" id="testdate" value="${esc(state.settings.testDate)}"></section>
    <section class="field"><h2>Progress</h2><p>Progress is saved on this device only. To move it to another device, download a backup here and load it there. Loading a backup replaces the progress on that device.</p>
      <div class="actions"><button class="btn" data-do="export">Download backup</button><label class="btn file">Load backup<input type="file" id="import" accept="application/json,.json"></label><button class="btn danger" data-do="reset">Delete progress</button></div></section>
    <section class="field"><h2>Offline</h2><p>${offlineReady ? 'Ready. All questions and pictures are stored on this device.' : location.protocol === 'file:' ? 'This single-file copy works without internet.' : 'Not stored on this device yet. Keep the app open while online until this changes.'}</p></section>
    <section class="field"><h2>Keyboard</h2><p>1 to 4 or A to D choose an answer, the arrow keys move between questions, and T turns English on or off.</p></section>
    <section class="field"><h2>About the content</h2><p>Where the questions, answers, translations and explanations come from.</p><p><a href="#/about">Sources and credits</a></p></section>`);
}

function about() {
  const own = questions.filter((q) => q.explanationSources?.length).length;
  return shell('settings', `<h1>Sources and credits</h1>
    <section class="field"><h2>Questions and pictures</h2><p>German questions, options and pictures come from the Gesamtfragenkatalog of the Federal Office for Migration and Refugees (BAMF), version of 7 May 2025. Press photos are left out of the public version, because their rights stay with the photographers. This is a private study app and is not connected to BAMF.</p></section>
    <section class="field"><h2>Explanations</h2>${own ? `<p>${own} explanations are written by Claude, an AI model, based on public sources such as the Federal Agency for Civic Education (bpb) and the Basic Law. The sources are linked under each one.</p>` : ''}
      ${own < questions.length ? `<p>${own ? 'The other ' + (questions.length - own) + ' are by' : 'By'} Abdullah Butt, from ${ext('https://github.com/abdullahbutt/leben-in-deutschland-test', 'leben-in-deutschland-test')}, licensed under ${ext('https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0')}.</p>` : ''}<p>None of the explanations are official text.</p></section>
    <section class="field"><h2>English translations</h2><p>By Artsiom Kaval, from ${ext('https://github.com/lezeroq/lebenindeutschland', 'lebenindeutschland')}, MIT licence. In the test, only the German text counts.</p></section>
    <section class="field"><h2>Answers and topics</h2><p>The catalogue has no answer key. All 310 answers here match BAMF's online test centre. Topics come from ${ext('https://github.com/leben-in-deutschland/leben-in-deutschland-app', 'leben-in-deutschland-app')}, MIT licence.</p></section>
    <section class="field"><h2>Typeface</h2><p>Sofia Sans by Lettersoup, SIL Open Font License 1.1.</p></section>`);
}

/* ---------- rendering ---------- */

let lastRoute = null;
function render() {
  const r = route();
  const focusId = document.activeElement?.id;
  let html;
  if (r === 'run') html = runScreen();
  else if (r === 'exam') html = examHome();
  else if (r === 'exam/run') html = examScreen();
  else if (r.startsWith('exam/result/')) html = examResult(r.slice(12));
  else if (r === 'questions') html = questionsScreen();
  else if (r === 'settings') html = settings();
  else if (r === 'about') html = about();
  else html = learn();
  if (typeof html !== 'string') return; // redirected
  app.innerHTML = html;
  const place = r + (r === 'run' ? state.run.i : r === 'exam/run' ? state.exam.i : '');
  if (place !== lastRoute) {
    const first = lastRoute === null;
    lastRoute = place;
    scrollTo(0, 0);
    if (!first) { const h = app.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  } else if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

function start(title, ids) {
  if (!ids.length) return;
  state.run = { title, ids, i: 0, answers: {} };
  revealed.clear();
  lastRoute = null;
  save();
  go('#/run');
}

function ask({ title, text, yes, no, danger }) {
  const d = document.getElementById('ask');
  d.innerHTML = `<h2 id="ask-title">${esc(title)}</h2><p>${esc(text)}</p><form method="dialog" class="actions"><button class="btn" value="no">${esc(no)}</button><button class="btn ${danger ? 'danger' : 'go'}" value="yes">${esc(yes)}</button></form>`;
  d.returnValue = '';
  d.showModal();
  return new Promise((res) => { d.onclose = () => res(d.returnValue === 'yes'); });
}

function closeExam() {
  const r = finishExam(state, byId, Date.now());
  save();
  const d = document.getElementById('ask');
  if (d.open) d.close();
  if (r && route() === 'exam/run') location.replace(`#/exam/result/${r.start}`);
  else render();
  return r;
}

const say = (t) => { live.textContent = ''; requestAnimationFrame(() => { live.textContent = t; }); };

const actions = {
  en() {
    // The exam starts in German only, like the real one, and keeps its own switch.
    if (route() === 'exam/run') state.exam.en = !state.exam.en; else state.settings.showEn = !state.settings.showEn;
    save(); renderKeepScroll();
  },
  save({ id }) { state.saved = state.saved.includes(id) ? state.saved.filter((x) => x !== id) : [...state.saved, id]; save(); renderKeepScroll(); },
  next() { start('mixed practice', nextSession(state, questions)); },
  mistakes() { start('mistakes', shuffle(questions.filter((q) => status(state, q.id) === 'review').map((q) => q.id))); },
  savedset() { start('saved', state.saved.filter((id) => byId.has(id))); },
  all() { start('all questions', questions.map((q) => q.id)); },
  topic({ topic }) { start(topic, topics().find(([t]) => t === topic)[1].map((q) => q.id)); },
  redo() { const r = state.run; start('missed questions', r.ids.filter((id) => r.answers[id] !== undefined && r.answers[id] !== byId.get(id).answer)); },
  open({ id }) { const ids = filtered().map((q) => q.id); start('question list', ids); state.run.i = ids.indexOf(id); save(); render(); },
  clear() { Object.assign(list, { term: '', status: 'all', topic: 'all' }); render(); },
  answer({ i }) {
    const run = state.run, q = byId.get(run.ids[run.i]), pick = Number(i);
    if (run.answers[q.id] !== undefined || revealed.has(q.id)) return;
    run.answers[q.id] = pick;
    record(state, q.id, pick === q.answer, Date.now());
    save(); render();
    navigator.vibrate?.(pick === q.answer ? 15 : [30, 60, 30]);
    document.getElementById('next')?.focus({ preventScroll: true });
    say(pick === q.answer ? 'Correct' : `Wrong. Correct answer: ${LETTERS[q.answer]}, ${q.options[q.answer].de}`);
  },
  reveal() { const r = state.run; revealed.add(r.ids[r.i]); render(); document.getElementById('next')?.focus({ preventScroll: true }); },
  why() { const h = app.querySelector('.why h2'); h.tabIndex = -1; h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); },
  back() { if (state.run.i > 0) { state.run.i--; save(); render(); } },
  forward() { state.run.i++; save(); render(); },
  examstart() { state.exam = drawExam(questions, Date.now()); lastRoute = null; save(); go('#/exam/run'); },
  examanswer({ i }) { const e = state.exam; e.answers[e.ids[e.i]] = Number(i); save(); render(); },
  examnext() { const e = state.exam; if (e.i < e.ids.length - 1) { e.i++; save(); render(); } },
  examback() { const e = state.exam; if (e.i > 0) { e.i--; save(); render(); } },
  jump({ i }) { state.exam.i = Number(i); save(); render(); },
  flag() { const e = state.exam, id = e.ids[e.i]; e.flags = e.flags.includes(id) ? e.flags.filter((x) => x !== id) : [...e.flags, id]; save(); render(); },
  async handin() {
    const open = state.exam.ids.length - Object.keys(state.exam.answers).length;
    const ok = await ask({ title: 'Hand in your exam?', text: open ? `${plural(open, 'question')} ${open === 1 ? 'is' : 'are'} still unanswered and will count as wrong.` : 'You have answered every question.', yes: 'Hand in exam', no: 'Keep working' });
    if (ok && state.exam) closeExam();
  },
  examredo({ start: s }) { const e = state.exams.find((x) => String(x.start) === s); start('missed in exam', e.ids.filter((id) => byId.has(id) && e.answers[id] !== byId.get(id).answer)); },
  async install() { installPrompt?.prompt(); await installPrompt?.userChoice; installPrompt = null; render(); },
  export() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...state, run: null, exam: null })], { type: 'application/json' }));
    a.download = `lid-progress-${localDay(Date.now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  async reset() {
    if (await ask({ title: 'Delete your progress?', text: 'This removes your answers, mistakes, saved questions and exam results from this device. It cannot be undone.', yes: 'Delete progress', no: 'Keep progress', danger: true })) {
      const { settings: s } = state; state = emptyState(); state.settings = s; save(); render(); showNotice('Progress deleted.');
    }
  },
};
function renderKeepScroll() { const y = scrollY; render(); scrollTo(0, y); }

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-do]');
  if (el && !el.disabled) actions[el.dataset.do]?.(el.dataset);
});
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'term') { list.term = ev.target.value; document.getElementById('rows').innerHTML = rows(); }
});
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.id === 'f-status' || t.id === 'f-topic') { list[t.id.slice(2)] = t.value; document.getElementById('rows').innerHTML = rows(); }
  if (t.id === 'testdate') { state.settings.testDate = t.value; save(); }
  if (t.id === 'import' && t.files[0]) {
    let next = null;
    try { next = readBackup(JSON.parse(await t.files[0].text())); } catch { /* handled below */ }
    t.value = '';
    if (!next) return showNotice('That file is not a backup from this app. Choose a file named lid-progress.');
    if (await ask({ title: 'Replace progress on this device?', text: `The backup has ${plural(Object.keys(next.answers).length, 'answered question')} and ${plural(next.exams.length, 'exam result')}.`, yes: 'Replace progress', no: 'Keep current' })) {
      state = next; save(); render(); showNotice('Backup loaded.');
    }
  }
});
document.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat || document.getElementById('ask').open || /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName)) return;
  const r = route(), k = ev.key.toLowerCase();
  if (r !== 'run' && r !== 'exam/run') return;
  if (k === 't') return actions.en();
  const i = '1234'.includes(k) ? '1234'.indexOf(k) : 'abcd'.indexOf(k);
  if (k.length === 1 && i >= 0) return document.getElementById(`opt-${i}`)?.click();
  if (k === 'arrowright') r === 'run' ? state.run.i < state.run.ids.length && actions.forward() : actions.examnext();
  if (k === 'arrowleft') r === 'run' ? actions.back() : actions.examback();
});
addEventListener('hashchange', render);
addEventListener('storage', (ev) => { if (ev.key === KEY) { state = load(); render(); } });
addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); installPrompt = ev; if (!route()) render(); });

let warned = false;
function tick() {
  if (!state.exam) { warned = false; return; }
  const left = state.exam.deadline - Date.now();
  if (left <= 0) { closeExam(); showNotice('Time is up. Your exam was handed in.'); return; }
  const el = document.getElementById('clock');
  if (el) { el.textContent = clock(left); el.classList.toggle('low', left < 300000); }
  if (left < 300000 && !warned) { warned = true; say('5 minutes left'); }
}

function offline() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.ready.then(() => { offlineReady = true; if (['', 'settings'].includes(route())) renderKeepScroll(); });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (w) => showNotice('A new version is ready.', 'Update now', () => w.postMessage('activate'));
    if (reg.waiting && hadController) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
  }).catch(() => showNotice('Offline storage could not be set up. Reload the page while online to try again.'));
  navigator.storage?.persist?.();
}

async function boot() {
  try {
    const inline = document.getElementById('questions');
    questions = inline ? JSON.parse(inline.textContent) : await (await fetch('data/questions.json')).json();
  } catch {
    app.innerHTML = '<main><h1>Questions could not be loaded</h1><p>Connect to the internet once and reload, so the app can store them on this device.</p><button class="btn go" onclick="location.reload()">Reload</button></main>';
    return;
  }
  byId = new Map(questions.map((q) => [q.id, q]));
  // Drop references to questions that no longer exist in the data.
  if (state.run?.ids.some((id) => !byId.has(id))) state.run = null;
  if (state.exam?.ids.some((id) => !byId.has(id))) state.exam = null;
  tick();
  render();
  setInterval(tick, 500);
  offline();
}
boot();
