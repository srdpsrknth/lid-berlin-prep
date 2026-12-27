# Leben in Deutschland: Berlin practice

An installable web app for the "Leben in Deutschland" test: all 300 general and 10 Berlin questions, English translations, explanations, a review of mistakes, and a mock exam (33 questions, 60 minutes, 17 to pass). It works offline after the first visit and keeps progress on the device.

This is a private study project. It is not connected to BAMF.

## Work on it

```
npm install
npm run build     # writes dist/ (the app) and dist-single/ (one HTML file for a computer)
npm run serve     # http://localhost:8080/lid/
npm test
CHROME=/path/to/chrome npm run test:browser
```

To refresh the questions, run `node scripts/import-data.mjs <folder>`, then push to `main`. The build stops if a question is incomplete. Installed apps offer the new version the next time they are opened online.

## Sources and licences

Details are in [data/SOURCES.md](data/SOURCES.md).

- German questions and pictures: BAMF Gesamtfragenkatalog, version of 7 May 2025. Rights stay with BAMF. Five press photos are left out, because their rights stay with the photographers.
- Explanations with linked sources (`explanationSources` in the data): written by Claude, an AI model, based on the sources named there.
- All other explanations: © Abdullah Butt, [leben-in-deutschland-test](https://github.com/abdullahbutt/leben-in-deutschland-test), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Non-commercial use only.
- English translations: © 2026 Artsiom Kaval, [lebenindeutschland](https://github.com/lezeroq/lebenindeutschland), MIT.
- Topics: [leben-in-deutschland-app](https://github.com/leben-in-deutschland/leben-in-deutschland-app), MIT.
- Typeface: Sofia Sans by Lettersoup, SIL Open Font License 1.1.
