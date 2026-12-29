# Weimar Reichstag simulation

A classroom simulation for a bilingual Grade 11 History course. Guiding question: Could a 5% hurdle have saved Weimar?

Build step 1 of 7 is done: data files and party info boxes for session 1.

## Which file does what

- `data/elections.json`: seats and votes, 1928 to November 1932
- `data/parties.json`: names, colours, and whether students or the app play a party
- `data/sessions/session1.json`: info boxes and events for session 1
- `data/glossary.json`: German terms that students can tap
- `data/sources.json`: all sources with links
- `docs/CLAIMS_TO_CHECK.md`: every historical claim, for checking before class use
- `docs/OPEN_QUESTIONS.md`: conflicts between sources, gaps and decisions
- `index.html`, `css/`, `js/`: the page that shows the info boxes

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
