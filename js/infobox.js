// Shows the party info boxes. All content comes from the files in /data,
// so you can change a text there without touching this code.

const load = async (path) => {
  const answer = await fetch(path);
  if (!answer.ok) throw new Error(`Could not load ${path}`);
  return answer.json();
};

const [{ parties }, { elections }, { sources }, { terms }, session] = await Promise.all([
  load("data/parties.json"), load("data/elections.json"), load("data/sources.json"),
  load("data/glossary.json"), load("data/sessions/session1.json")
]);
const election = elections.find((e) => e.id === session.election);
const infoDialog = document.getElementById("info-dialog");
const termDialog = document.getElementById("term-dialog");

// Turns special characters into harmless text, so data can never become HTML code.
const safe = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Makes [[Term]] tappable and highlights [Fact missing].
const rich = (text) => safe(text)
  .replace(/\[\[(.+?)\]\]/g, '<button class="term" data-term="$1">$1</button>')
  .replace(/\[Fact missing\]/g, '<span class="missing">[Fact missing]</span>');

const value = (number, unit = "") => (number === null ? rich("[Fact missing]") : `${number}${unit}`);

const sourceNote = (id) => {
  const s = sources[id];
  if (!s) return "";
  const title = s.url ? `<a href="${safe(s.url)}" target="_blank" rel="noopener">${safe(s.title)}</a>` : safe(s.title);
  return `<span class="source">Source: ${title}</span>`;
};

const factList = (heading, facts) =>
  `<h3>${heading}</h3><ul>${facts.map((f) => `<li>${rich(f.text)} ${f.inferred ? '<span class="inferred">Our interpretation</span> ' : ""}${sourceNote(f.source)}</li>`).join("")}</ul>`;

const closeButton = '<p><button class="close" data-close>Close</button></p>';

function openParty(party) {
  const box = session.infoBoxes[party.id];
  const result = election.results.find((r) => r.party === party.id);
  infoDialog.style.setProperty("--party", party.colour);
  infoDialog.innerHTML = `
    <h2 id="info-heading">${safe(party.short)}: ${safe(party.nameEn)}</h2>
    <p lang="de">${safe(party.nameDe)}</p>
    <p>${value(result.seats)} of ${value(election.totalSeats)} seats, ${value(result.votePercent, "%")} of the vote ${sourceNote(result.source ?? election.source)}</p>
    ${factList("Voters", box.voters)}
    ${factList("Programme", box.programme)}
    ${factList("Red lines", box.redLines)}
    ${factList("Open to negotiation", box.negotiable)}
    ${factList("Priorities", box.priorities)}
    ${factList("Possible partners", box.partners)}
    <h3>Source extract</h3>
    <blockquote lang="de">${rich(box.extract.original)}</blockquote>
    <p>${rich(box.extract.translation)}</p>
    <p class="source">${rich(box.extract.origin)} ${sourceNote(box.extract.source)}</p>
    ${closeButton}`;
  infoDialog.showModal();
}

function openTerm(name) {
  const entry = terms[name];
  termDialog.innerHTML = `<h2 id="term-heading" lang="de">${safe(name)}</h2>
    <p>${rich(entry ? entry.text : "[Fact missing]")}</p>${entry ? sourceNote(entry.source) : ""}${closeButton}`;
  if (!termDialog.open) termDialog.showModal();
}

document.getElementById("session-title").textContent = `${session.title}, ${session.period}`;

const list = document.getElementById("party-list");
for (const party of parties) {
  const result = election.results.find((r) => r.party === party.id);
  const button = document.createElement("button");
  button.className = "party";
  button.style.setProperty("--party", party.colour);
  button.innerHTML = `<strong>${safe(party.short)}</strong>${safe(party.nameEn)}<br>Seats: ${value(result.seats)}` +
    (party.playedBy === "app" ? "<br>Played by the app" : "");
  button.disabled = !session.infoBoxes[party.id]; // no info box for parties the app plays
  button.addEventListener("click", () => openParty(party));
  list.append(button);
}

document.getElementById("events").innerHTML = session.events.length
  ? session.events.map((e) => `<li><strong>${safe(e.date)}</strong> ${rich(e.text)} ${sourceNote(e.source)}</li>`).join("")
  : `<li>${rich("[Fact missing]")}</li>`;

// One listener handles every glossary term and every Close button.
document.addEventListener("click", (event) => {
  const term = event.target.closest("[data-term]");
  if (term) openTerm(term.dataset.term);
  if (event.target.closest("[data-close]")) event.target.closest("dialog").close();
});
