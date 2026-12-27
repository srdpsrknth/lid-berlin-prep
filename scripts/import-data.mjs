// Copies question data into data/ for the public repository, leaving out the press photos.
// Usage: node scripts/import-data.mjs <folder with questions.json, SOURCES.md and images/>
// The photos' rights stay with the photographers. To publish one, remove its id from WITHHELD.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WITHHELD = ['g055', 'g070', 'g181', 'g216', 'g235'];
const from = process.argv[2], to = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
if (!from) throw new Error('Pass the folder that holds questions.json.');
const questions = JSON.parse(readFileSync(join(from, 'questions.json'), 'utf8'));
rmSync(join(to, 'images'), { recursive: true, force: true });
mkdirSync(join(to, 'images'), { recursive: true });
for (const q of questions) {
  if (!q.image) continue;
  if (WITHHELD.includes(q.id)) q.image.src = null;
  else cpSync(join(from, q.image.src), join(to, q.image.src));
}
writeFileSync(join(to, 'questions.json'), JSON.stringify(questions, null, 1) + '\n');
cpSync(join(from, 'SOURCES.md'), join(to, 'SOURCES.md'));
console.log(`${questions.length} questions, ${questions.filter((q) => q.image?.src).length} pictures, ${questions.filter((q) => q.image && !q.image.src).length} photos left out.`);
