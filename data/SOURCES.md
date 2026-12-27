# Sources for questions.json (built 27 Dec 2026)

310 questions: g001-g300 (general) and be01-be10 (Berlin), in BAMF catalogue numbering and option order.
`answer` is the 0-based index into `options`.

| Field | Source | Terms |
| --- | --- | --- |
| German questions and options | BAMF Gesamtfragenkatalog, Stand 07.05.2025, as extracted in github.com/leben-in-deutschland/leben-in-deutschland-app @ 3247698 (src/catalogue/data/bamf-catalogue.json). Identical, ignoring punctuation and case, to a second extraction in github.com/lezeroq/lebenindeutschland @ 7852ad6. | Official BAMF publication; repos MIT |
| Images | Catalogue pictures, via leben-in-deutschland-app (src/web/public/questions). Photo credits are printed inside the images. | Rights stay with BAMF and the credited photographers; personal study use |
| English translations | lezeroq/lebenindeutschland @ 7852ad6 (translations/en.json) | MIT, (c) 2026 Artsiom Kaval |
| Explanations (de, en) | abdullahbutt/leben-in-deutschland-test @ f3d2f95 (quiz-data.json) | CC BY-NC 4.0, (c) Abdullah Butt: credit required, non-commercial only |
| Topics | Category field of leben-in-deutschland-app (src/web/data/question.json) | MIT |
| Image alt texts | Written by Claude | |

Neither translation nor explanation source says how its texts were written. They are not BAMF material.

## Answer cross-check

The catalogue PDF has no answer key. All 310 answers agree across three keys:
1. lezeroq (states it was taken from BAMF's online test centre, oet.bamf.de, on 15 Oct 2026)
2. abdullahbutt
3. leben-in-deutschland-app (27 questions have older wording there and were matched by similarity)

No disagreements. The three projects may not have compiled their keys entirely independently.

## Questions that can go out of date
g072 (Chancellor), g073 (largest Bundestag groups), g075 (Federal President; a new one is elected in early 2027), g236 area (EU size).

## Licences to note
The app must show the CC BY-NC credit for explanations (for example on an About screen).
