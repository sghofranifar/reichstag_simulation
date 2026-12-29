// Run with: node tools/check-data.mjs
// 1. Finds mistakes in the data files (unknown sources, seats that do not add up, unknown glossary terms).
// 2. Writes docs/CLAIMS_TO_CHECK.md, the list of historical claims for the teacher to check.
import { readFileSync, writeFileSync } from "node:fs";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const { sources } = read("data/sources.json"), { parties } = read("data/parties.json");
const { elections } = read("data/elections.json"), { terms } = read("data/glossary.json");
const session = read("data/sessions/session1.json");
const errors = [], claims = [];
let missing = 0;

const claim = (where, text, source) => {
  if (text.includes("[Fact missing]")) { missing++; claims.push([where, text, sources[source]?.url ?? "none yet"]); return; }
  if (!sources[source]) errors.push(`${where}: no valid source`);
  else if (!sources[source].consulted) errors.push(`${where}: source "${source}" was never opened`);
  for (const [, term] of text.matchAll(/\[\[(.+?)\]\]/g)) if (!terms[term]) errors.push(`${where}: "${term}" is not in the glossary`);
  claims.push([where, text, sources[source]?.url ?? source]);
};

for (const e of elections) {
  for (const r of e.results) {
    if (!parties.some((p) => p.id === r.party)) errors.push(`Election ${e.id}: unknown party ${r.party}`);
    const text = r.seats === null ? "[Fact missing]" : `${r.seats} seats, ${r.votePercent ?? "[Fact missing]"}%`;
    claim(`Election ${e.id}, ${r.party}`, text, r.source ?? e.source);
  }
  const sum = e.results.reduce((n, r) => n + (r.seats ?? 0), 0);
  if (e.totalSeats !== null && sum !== e.totalSeats) errors.push(`Election ${e.id}: seats add up to ${sum}, not ${e.totalSeats}`);
}
for (const ev of session.events) claim(`Event ${ev.date}`, ev.text, ev.source);
for (const [id, box] of Object.entries(session.infoBoxes)) {
  for (const part of ["voters", "programme", "redLines", "negotiable", "priorities", "partners"])
    for (const f of box[part]) claim(`${id}, ${part}${f.inferred ? " (our interpretation)" : ""}`, f.text, f.source);
  claim(`${id}, extract`, `${box.extract.original} / ${box.extract.translation} (${box.extract.origin})`, box.extract.source);
}
for (const [name, t] of Object.entries(terms)) claim(`Glossary, ${name}`, t.text, t.source);

const cell = (s) => String(s).replaceAll("|", "\\|").replaceAll("\n", " ");
writeFileSync("docs/CLAIMS_TO_CHECK.md",
  "# Historical claims to check before class use\n\nWritten by tools/check-data.mjs. Edit the data files, then run the script again.\n\n| Checked | Where | Claim | Source |\n|---|---|---|---|\n" +
  claims.map((c) => `| [ ] | ${c.map(cell).join(" | ")} |`).join("\n") + "\n");
console.log(`${claims.length} claims listed, ${missing} with [Fact missing], ${errors.length} errors`);
errors.forEach((e) => console.log("ERROR", e));
process.exitCode = errors.length ? 1 : 0;
