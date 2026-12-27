# Sources for questions.json (built 27 Dec 2026)

310 questions: g001-g300 (general) and be01-be10 (Berlin), in BAMF catalogue numbering and option order.
`answer` is the 0-based index into `options`.

| Field | Source | Terms |
| --- | --- | --- |
| German questions and options | BAMF Gesamtfragenkatalog, Stand 07.05.2025, as extracted in github.com/leben-in-deutschland/leben-in-deutschland-app @ 3247698 (src/catalogue/data/bamf-catalogue.json). Identical, ignoring punctuation and case, to a second extraction in github.com/lezeroq/lebenindeutschland @ 7852ad6. | Official BAMF publication; repos MIT |
| Images | Catalogue pictures, via leben-in-deutschland-app (src/web/public/questions). Photo credits are printed inside the images. | Rights stay with BAMF and the credited photographers; personal study use |
| English translations | lezeroq/lebenindeutschland @ 7852ad6 (translations/en.json) | MIT, (c) 2026 Artsiom Kaval |
| Explanations (de, en), all 310 | Written by Claude in German and English from sources it opened (mainly bpb, the Basic Law, federal laws, Berlin.de, Bundestag, Destatis; three questions use deutschland.de). Each question lists its pages in `explanationSources`. Where a page covers the topic but not every detail of a question, the explanation also relies on the official answer. | Claude's own wording; sources are linked, not copied |
| Topics | Category field of leben-in-deutschland-app (src/web/data/question.json) | MIT |
| Image alt texts | Written by Claude | |

The translation source does not say how its texts were written. Neither translations nor explanations are BAMF material.

## Answer cross-check

The catalogue PDF has no answer key. All 310 answers were checked against:
1. BAMF's online test centre (oet.bamf.de, Berlin catalogue): all 310 answers match.
2. Three answer keys (lezeroq, abdullahbutt, leben-in-deutschland-app): all agree on all 310.
3. Further community lists (justpilot, kailashbuki, aminnoura and others): the few differences were errors in those lists; BAMF's test centre agrees with this file every time.

Every German question and option was also found in the official BAMF catalogue PDF (Stand 07.05.2025).
Some community lists copy the test centre, so they are not all independent.

## Questions that can go out of date
g072 (Chancellor), g073 (largest Bundestag groups), g075 (Federal President; a new one is elected in early 2027), g236 area (EU size).

## Licences to note
No CC BY-NC text remains in questions.json, so no such credit is needed.
