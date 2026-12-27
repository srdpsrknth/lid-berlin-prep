// Builds dist/ (the installable app) and dist-single/ (one self-contained HTML file for a computer).
// Usage: node scripts/build.mjs [--data <folder with questions.json and images/>] [--placeholder]. Default folder: data/
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeholderImage, placeholders } from './placeholders.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv.indexOf('--data');
const data = arg > 0 ? process.argv[arg + 1] : join(root, 'data');
const src = join(root, 'src'), dist = join(root, 'dist'), single = join(root, 'dist-single');

const fake = process.argv.includes('--placeholder');
if (!fake && !existsSync(join(data, 'questions.json'))) throw new Error(`No questions.json in ${data}. Pass --data <folder>, or --placeholder for stand-in questions.`);
const questions = fake ? placeholders() : JSON.parse(readFileSync(join(data, 'questions.json'), 'utf8'));

// Stop on data that would break practice or scoring; only report what the app can live without.
const errors = [], seen = new Set();
for (const q of questions) {
  const bad = (m) => errors.push(`${q.id}: ${m}`);
  if (!/^(g\d{3}|be\d{2})$/.test(q.id) || seen.has(q.id)) bad('invalid or repeated id');
  seen.add(q.id);
  if (q.scope !== (q.id.startsWith('be') ? 'berlin' : 'general')) bad('scope does not match id');
  if (!q.question?.de?.trim()) bad('no German question');
  if (q.options?.length !== 4 || q.options.some((o) => !o.de?.trim())) bad('needs 4 German options');
  if (![0, 1, 2, 3].includes(q.answer)) bad('answer must be 0 to 3');
  if (q.explanationSources?.some((s) => !s.name || !/^https:\/\//.test(s.url))) bad('explanation source needs a name and an https address');
  if (q.image?.src && !fake && (!/^images\/[\w.-]+$/.test(q.image.src) || !existsSync(join(data, q.image.src)))) bad(`image missing: ${q.image.src}`);
}
const n = (f) => questions.filter(f).length;
if (n((q) => q.scope === 'general') !== 300 || n((q) => q.scope === 'berlin') !== 10) errors.push(`expected 300 general and 10 Berlin questions, got ${n((q) => q.scope === 'general')} and ${n((q) => q.scope === 'berlin')}`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

for (const d of [dist, single]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); }
for (const f of ['index.html', 'style.css', 'manifest.webmanifest', 'icons']) cpSync(join(src, f), join(dist, f), { recursive: true });
cpSync(join(root, 'node_modules/@fontsource-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2'), join(dist, 'sofia-sans.woff2'));
await build({ entryPoints: [join(src, 'app.js')], bundle: true, minify: true, target: ['safari15', 'chrome100', 'firefox100'], outfile: join(dist, 'app.js') });
mkdirSync(join(dist, 'data/images'), { recursive: true });
writeFileSync(join(dist, 'data/questions.json'), JSON.stringify(questions));
if (fake) writeFileSync(join(dist, 'data/images/placeholder.svg'), placeholderImage);
else for (const s of new Set(questions.filter((q) => q.image?.src).map((q) => q.image.src))) cpSync(join(data, s), join(dist, 'data', s));

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(dist).map((f) => relative(dist, f)).sort();
const swSource = readFileSync(join(src, 'sw.js'), 'utf8');
const hash = createHash('sha256').update(swSource);
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
// './' stands for index.html, because some hosts redirect index.html.
const list = ['./', ...files.filter((f) => f !== 'index.html')];
writeFileSync(join(dist, 'sw.js'), swSource.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(list)));

const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2' };
const uri = (f) => `data:${mime[extname(f).toLowerCase()]};base64,${readFileSync(join(dist, f)).toString('base64')}`;
const text = (f) => readFileSync(join(dist, f), 'utf8');
const inlined = JSON.stringify(questions.map((q) => (q.image?.src ? { ...q, image: { ...q.image, src: uri('data/' + q.image.src) } } : q))).replace(/</g, '\\u003c');
const page = text('index.html')
  .replace(/<meta http-equiv="Content-Security-Policy".*\n/, '') // this copy has everything inline
  .replace(/<link rel="(manifest|apple-touch-icon)".*\n/g, '')
  .replace('icons/icon.svg', () => uri('icons/icon.svg'))
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${text('style.css').replace('sofia-sans.woff2', uri('sofia-sans.woff2'))}</style>`)
  .replace('<script src="app.js"></script>', () => `<script type="application/json" id="questions">${inlined}</script>\n<script>${text('app.js').replace(/<\/script/g, '<\\/script')}</script>`);
writeFileSync(join(single, 'leben-in-deutschland.html'), page);

console.log(`${fake ? 'PLACEHOLDER questions' : 'Real questions'}: ${questions.length}. Without English: ${n((q) => !q.question.en || q.options.some((o) => !o.en))}. Without explanation: ${n((q) => !q.explanation?.de && !q.explanation?.en)}. With picture: ${n((q) => q.image?.src)}, with photo credit: ${n((q) => q.image?.credit)}. Offline files: ${list.length}.`);
