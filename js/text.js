// Loads the data files and turns their texts into HTML.
const load = async (path) => {
  const answer = await fetch(path);
  if (!answer.ok) throw new Error(`Could not load ${path}`);
  return answer.json();
};
const [p, e, s, t, session, rules] = await Promise.all(
  ["parties", "elections", "sources", "glossary", "sessions/session1", "rules"].map((f) => load(`data/${f}.json`)));

export { session, rules };
export const parties = p.parties, sources = s.sources, terms = t.terms;
export const party = Object.fromEntries(parties.map((x) => [x.id, x]));
export const election = e.elections.find((x) => x.id === session.election);
export const result = Object.fromEntries(election.results.map((r) => [r.party, r]));
export const VOTE_WORDS = { yes: "Yes", no: "No", abstain: "Abstain" };
export const VOTE_SIGNS = { yes: "✓", no: "✕", abstain: "–" };

// Turns special characters into harmless text, so data can never become HTML code.
export const safe = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Makes [[Term]] tappable and highlights [Fact missing].
export const rich = (text) => safe(text)
  .replace(/\[\[(.+?)\]\]/g, '<button class="term" data-term="$1">$1</button>')
  .replace(/\[Fact missing\]/g, '<span class="missing">[Fact missing]</span>');
export const value = (n, unit = "") => (n === null ? rich("[Fact missing]") : `${n}${unit}`);

// Sources are small numbers. Every panel starts a new list with footnotes().
export function footnotes() {
  const ids = [];
  return {
    mark(id) {
      if (!sources[id]) return "";
      if (!ids.includes(id)) ids.push(id);
      const n = ids.indexOf(id) + 1;
      return `<button class="note" data-source="${safe(id)}" aria-label="Source ${n}: ${safe(sources[id].title)}">${n}</button>`;
    },
    list: () => (ids.length ? `<details class="sources"><summary>Sources (${ids.length})</summary><ol>${ids.map((id) => `<li>${sourceLink(id)}</li>`).join("")}</ol></details>` : "")
  };
}
export const sourceLink = (id) => {
  const x = sources[id];
  return x.url ? `<a href="${safe(x.url)}" target="_blank" rel="noopener">${safe(x.title)}</a>` : safe(x.title);
};
