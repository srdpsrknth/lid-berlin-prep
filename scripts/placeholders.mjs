// Stand-in questions in the agreed shape, used only while the real data file is missing.
export function placeholders() {
  const topics = ['Politik in der Demokratie', 'Geschichte und Verantwortung', 'Mensch und Gesellschaft'];
  return Array.from({ length: 310 }, (_, i) => {
    const berlin = i >= 300, n = berlin ? i - 299 : i + 1;
    const en = i % 7 !== 3;
    return {
      id: (berlin ? 'be' + String(n).padStart(2, '0') : 'g' + String(n).padStart(3, '0')), scope: berlin ? 'berlin' : 'general', number: n,
      topic: berlin ? 'Berlin' : topics[Math.floor(i / 100)],
      question: { de: `Platzhalterfrage ${i + 1}: Hier steht später eine Frage aus dem amtlichen Katalog, die auch länger sein kann.`, en: en ? `Placeholder question ${i + 1}: a question from the official catalogue will appear here later.` : '' },
      options: [0, 1, 2, 3].map((k) => ({ de: `Antwortmöglichkeit ${k + 1} zur Platzhalterfrage`, en: en ? `Placeholder answer ${k + 1}` : '' })),
      answer: i % 4, image: i % 50 === 20 ? { src: 'images/placeholder.svg', alt: { de: 'Platzhalterbild', en: 'Placeholder picture' } } : null,
      explanation: i % 3 ? { de: 'Hier steht eine kurze Erklärung.', en: 'A short explanation appears here.' } : null,
      explanationSource: i % 3 ? 'placeholder' : null, translationSource: 'placeholder',
    };
  });
}
export const placeholderImage = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200" fill="#ccd"/><text x="200" y="110" text-anchor="middle" font-size="28">Platzhalterbild</text></svg>';
