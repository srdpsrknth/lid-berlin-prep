// Copies question data into data/ and adds the photo credits, which the app shows as text.
// Usage: node scripts/import-data.mjs <folder with questions.json, SOURCES.md and images/>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// As printed in the pictures. A photo must never be published without its credit.
const CREDITS = {
  g055: '© Deutscher Bundestag/Achim Melde',
  g070: '© Bundesregierung/Engelbert Reineke',
  g181: '© Bundesregierung/Engelbert Reineke',
  g216: '© Deutscher Bundestag/Janine Schmitz',
  g235: '© Bundesregierung/Richard Schulze-Vorberg',
};
const from = process.argv[2], to = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
if (!from) throw new Error('Pass the folder that holds questions.json.');
const questions = JSON.parse(readFileSync(join(from, 'questions.json'), 'utf8'));
rmSync(join(to, 'images'), { recursive: true, force: true });
mkdirSync(join(to, 'images'), { recursive: true });
for (const q of questions) {
  if (!q.image) continue;
  if (CREDITS[q.id]) q.image.credit = CREDITS[q.id];
  cpSync(join(from, q.image.src), join(to, q.image.src));
}
writeFileSync(join(to, 'questions.json'), JSON.stringify(questions, null, 1) + '\n');
cpSync(join(from, 'SOURCES.md'), join(to, 'SOURCES.md'));
console.log(`${questions.length} questions, ${questions.filter((q) => q.image).length} pictures, ${questions.filter((q) => q.image?.credit).length} with a photo credit.`);
