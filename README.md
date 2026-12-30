# Weimar Reichstag simulation

A classroom simulation for a bilingual Grade 11 History course. Guiding question: Could a 5% hurdle have saved Weimar?

Done so far: the 3D chamber and four rounds with info boxes, consequence bars, a comparison with the real roll call and an evaluation. A window shows the results of all nine elections from 1919 to 1933. There is a German and English switch, minutes of every round and a guide with questions and answers.

The four rounds:

1. `cruiser`, 16 November 1928: stop building Panzerkreuzer A?
2. `decree`, 18 July 1930: lift the emergency decrees?
3. `toleration`, 18 October 1930: pass over the motions of no confidence against Brüning?
4. `papen`, 12 September 1932: lift the decrees and withdraw confidence from Papen?

Add `?round=decree` to the address to open one round directly.

The teacher view, save codes, secret agreements and the rule lab do not exist yet. Answers and minutes stay on the iPad on which they were written, unless a group saves them as a file.

## Which file does what

- `data/elections.json`: seats, votes and turnout of all elections, 1919 to 1933
- `data/parties.json`: names, colours, and whether students or the app play a party
- `data/sessions/session1.json`, `session2.json`, `session3.json`: rounds, info boxes and events of the three sessions
- `data/guide.json`: the guide behind the button "How to play", with the questions and answers
- `data/ui.json`: all buttons and headings
- `data/glossary.json`: German terms that students can tap
- `data/sources.json`: all sources with links
- `docs/CLAIMS_TO_CHECK.md`: every historical claim, for checking before class use
- `test.html`, `js/test-scene.js`: test scene for look and speed, not part of the app
- `docs/THREE_NOTES.md`: notes on three.js 0.188.0 and the test scene
- `docs/OPEN_QUESTIONS.md`: conflicts between sources, gaps and decisions
- `data/rules.json`: goals, consequence rules and evaluation questions. All numbers are model assumptions.
- `index.html`, `css/style.css`: the page and its look
- `js/app.js`: the course of a round, all buttons and panels
- `js/minutes.js`: the minutes (German: Protokoll), their list, files and printed version
- `js/results.js`: the window with the election results
- `js/rules.js`: counts votes and applies the consequence rules
- `js/seats.js`: works out where each deputy sits
- `js/chamber3d.js`: the 3D chamber (three.js)
- `js/materials.js`: wood, soft shadows, people and vote cards
- `js/models.js`: shapes of people and benches
- `js/chamber2d.js`: the flat seating plan (D3)
- `js/text.js`: loads the data and turns it into text with glossary terms and source numbers
- `lib/`: three.js, D3 and two fonts, packed with the site. `tools/libs/` shows how to renew them.

## Changing a text

Every text exists twice: `text` is English and `textDe` below it is German. Open the data file on GitHub, edit both and commit. In German texts, `[[Volksentscheid|Volksentscheids]]` shows the second form and opens the explanation of the first. Then run the checker, which finds missing sources, missing translations and seats that do not add up, and updates the claims list:

```bash
node tools/check-data.mjs
```

## Looking at the page on a computer

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in the browser.

## If the 3D picture causes trouble

- Open "Options" to lower the picture quality or to switch to the flat seating plan with the same functions.
- Add `?lang=de` or `?lang=en` to the address to start in one language.
- Add `?webgl` to the address to use the older graphics standard WebGL 2 in place of WebGPU.
