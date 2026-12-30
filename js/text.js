// Loads the data files, knows the current language and turns texts into HTML.
const load = async (path) => {
  const answer = await fetch(path);
  if (!answer.ok) throw new Error(`Could not load ${path}`);
  return answer.json();
};
const [p, e, s, g, rules, ui, guide, ...sessions] = await Promise.all(
  ["parties", "elections", "sources", "glossary", "rules", "ui", "guide", "sessions/session1", "sessions/session2", "sessions/session3"].map((f) => load(`data/${f}.json`)));

// ---- Which sitting? The address can set it (?round=decree), otherwise the last choice on this iPad counts. ----
export const rounds = sessions.flatMap((x) => x.rounds);
const ROUND_KEY = "reichstag-round";
const lastRound = () => { try { return localStorage.getItem(ROUND_KEY); } catch { return null; } };
const asked = new URLSearchParams(location.search).get("round") ?? lastRound();
export const round = rounds.find((x) => x.id === asked) ?? rounds[0];
export const session = sessions.find((x) => x.rounds.includes(round));
export const infoBoxes = round.infoBoxes ?? session.infoBoxes;
// Another sitting needs another chamber, so the page loads again. Nothing is lost: every sitting is saved on its own.
export function openRound(id) {
  try { localStorage.setItem(ROUND_KEY, id); } catch { /* storage is switched off, then the address has to do it */ }
  const url = new URL(location.href);
  if (self !== top && !url.searchParams.has("round")) return location.reload(); // inside another page the address may be fixed
  url.searchParams.set("round", id);
  location.assign(url);
}

export { rules, guide };
export const parties = p.parties, sources = s.sources, terms = g.terms;
export const party = Object.fromEntries(parties.map((x) => [x.id, x]));
export const elections = e.elections;
export const election = elections.find((x) => x.id === round.election);
export const result = Object.fromEntries(election.results.map((r) => [r.party, r]));
// Seats on the day of the vote. Groups could change between elections, then the round has numbers of its own.
export const seats = round.groupSeats ?? Object.fromEntries(election.results.filter((r) => r.seats).map((r) => [r.party, r.seats]));
export const totalSeats = Object.values(seats).reduce((a, b) => a + b, 0);
// The Deutsche Staatspartei was the DDP until July 1930, so a round can give a party another name.
export const partyIn = (id, r = round) => ({ ...party[id], ...r?.partyNames?.[id] });
export const VOTE_SIGNS = { yes: "✓", no: "✕", abstain: "–" };

// ---- Language. The address can set it (?lang=de), otherwise the last choice on this iPad counts. ----
const LANG_KEY = "reichstag-language";
let stored = null;
try { stored = localStorage.getItem(LANG_KEY); } catch { /* storage is switched off */ }
const wanted = new URLSearchParams(location.search).get("lang") ?? stored;
export let lang = wanted === "de" ? "de" : "en";
document.documentElement.lang = lang;
export function setLang(next) {
  lang = next; document.documentElement.lang = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* see above */ }
}

// t("nSeats", { n: 5 }) takes a text of the app from data/ui.json
export const t = (key, fill = {}) => ui.texts[key][lang].replace(/\{(\w+)\}/g, (all, name) => fill[name] ?? all);
// tr(fact) takes a text from the data: "text" in English, "textDe" in German
export const tr = (entry, field = "text") => (lang === "de" ? entry[`${field}De`] ?? entry[field] : entry[field]);
export const shortName = (id, r = round) => (party[id] ? tr(partyIn(id, r), "short") : String(id));
export const longDate = (iso) => new Date(iso.length === 10 ? `${iso}T12:00` : iso)
  .toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "long", year: "numeric" });

// Turns special characters into harmless text, so data can never become HTML code.
export const safe = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Makes [[Term]] or [[Term|other form]] tappable and highlights missing facts.
const missing = () => `<span class="missing">${lang === "de" ? "[Fakt fehlt]" : "[Fact missing]"}</span>`;
export const rich = (text) => safe(text)
  .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, term, form) => `<button class="term" data-term="${term}">${form ?? term}</button>`)
  .replace(/\[(Fact missing|Fakt fehlt)\]/g, missing);
export const value = (n) => (n === null ? missing() : String(n));
export const percent = (n) => (n === null ? missing() : lang === "de" ? `${n.toFixed(1).replace(".", ",")} %` : `${n.toFixed(1)}%`);

// Sources are small numbers. Every panel starts a new list with footnotes().
export function footnotes() {
  const ids = [];
  return {
    mark(id) {
      if (!sources[id]) return "";
      if (!ids.includes(id)) ids.push(id);
      const n = ids.indexOf(id) + 1;
      return `<button class="note" data-source="${safe(id)}" aria-label="${t("source")} ${n}: ${safe(tr(sources[id], "title"))}">${n}</button>`;
    },
    list: () => (ids.length ? `<details class="sources"><summary>${t("sources", { n: ids.length })}</summary><ol>${ids.map((id) => `<li>${sourceLink(id)}</li>`).join("")}</ol></details>` : "")
  };
}
export const sourceLink = (id) => {
  const x = sources[id], title = safe(tr(x, "title"));
  return x.url ? `<a href="${safe(x.url)}" target="_blank" rel="noopener">${title}</a>` : title;
};
