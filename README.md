# Weimar Reichstag simulation

A classroom simulation for a bilingual Grade 11 History course. Guiding question: Could a 5% hurdle have saved Weimar?

Done so far: data files and info boxes for session 1, the 3D chamber, and round 1 (the cruiser vote) with consequence bars and evaluation.

The teacher view, save codes and secret agreements do not exist yet. Answers stay on the iPad on which they were written.

## Which file does what

- `data/elections.json`: seats and votes, 1928 to November 1932
- `data/parties.json`: names, colours, and whether students or the app play a party
- `data/sessions/session1.json`: info boxes and events for session 1
- `data/glossary.json`: German terms that students can tap
- `data/sources.json`: all sources with links
- `docs/CLAIMS_TO_CHECK.md`: every historical claim, for checking before class use
- `docs/OPEN_QUESTIONS.md`: conflicts between sources, gaps and decisions
- `data/rules.json`: goals, consequence rules and evaluation questions. All numbers are model assumptions.
- `index.html`, `css/style.css`: the page and its look
- `js/app.js`: the course of a round, all buttons and panels
- `js/rules.js`: counts votes and applies the consequence rules
- `js/seats.js`: works out where each deputy sits
- `js/chamber3d.js`: the 3D chamber (three.js)
- `js/chamber2d.js`: the flat seating plan (D3)
- `js/text.js`: loads the data and turns it into text with glossary terms and source numbers
- `lib/`: three.js, D3 and two fonts, packed with the site. `tools/libs/` shows how to renew them.

## Changing a text

Open the data file on GitHub, edit the text between the quotation marks and commit. Then run the checker, which finds missing sources and seats that do not add up, and updates the claims list:

```bash
node tools/check-data.mjs
```

## Looking at the page on a computer

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in the browser.

## If the 3D picture causes trouble

- Tap "Quality: high" to switch to low quality, or "Flat view" for the seating plan with the same functions.
- Add `?webgl` to the address to use the older graphics standard WebGL 2 in place of WebGPU.
