// Run with: node tools/check-data.mjs
// 1. Finds mistakes in the data files (unknown sources, seats that do not add up, unknown glossary terms).
// 2. Writes docs/CLAIMS_TO_CHECK.md, the list of historical claims for the teacher to check.
import { readFileSync, writeFileSync } from "node:fs";
import { countVotes, consequences, allowedVotes, VOTES } from "../js/rules.js";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const { sources } = read("data/sources.json"), { parties } = read("data/parties.json");
const { elections } = read("data/elections.json"), { terms } = read("data/glossary.json");
const session = read("data/sessions/session1.json"), rules = read("data/rules.json");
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

// The rounds: texts, votes and rules
const seats = Object.fromEntries(elections.find((e) => e.id === session.election).results.map((r) => [r.party, r.seats]));
const groups = parties.filter((p) => p.playedBy === "group").map((p) => p.id);
for (const round of session.rounds) {
  const where = `Round "${round.title}"`;
  claim(`${where}, motion`, round.motion, round.motionSource);
  round.situation.forEach((f) => claim(`${where}, situation`, f.text, f.source));
  round.history.facts.forEach((f) => claim(`${where}, history`, f.text, f.source));
  for (const [id, v] of Object.entries(round.history.votes)) {
    claim(`${where}, real vote of ${id}`, `${v.yes} yes, ${v.no} no, ${v.abstain} abstentions (group of ${v.group})`, round.history.source);
    if (v.yes + v.no + v.abstain > Math.min(v.group, seats[id])) errors.push(`${where}: more votes than deputies for ${id}`);
  }
  for (const v of VOTES) {
    const sum = Object.values(round.history.votes).reduce((n, x) => n + x[v], 0);
    if (sum !== round.history.totals[v]) errors.push(`${where}: the ${v} votes add up to ${sum}, not ${round.history.totals[v]}`);
  }
  for (const [id, split] of Object.entries(round.appVotes))
    if (Object.values(split).reduce((a, b) => a + b, 0) !== seats[id]) errors.push(`${where}: the app votes of ${id} do not match its seats`);
  for (const id of groups) {
    if (!round.positions[id]) { errors.push(`${where}: no position for ${id}`); continue; }
    claim(`${where}, party line of ${id}`, `${round.positions[id].line}. ${round.positions[id].reason}`, round.history.source);
    const real = round.history.votes[id];
    if (!real[round.positions[id].line]) errors.push(`${where}: the line of ${id} does not match the roll call`);
  }
  // Play every possible combination of votes once, to be sure that no combination breaks the app
  const plays = groups.reduce((list, id) => list.flatMap((v) => allowedVotes(round, id).map((x) => ({ ...v, [id]: x }))), [{}]);
  let passes = 0;
  for (const votes of plays) {
    const o = countVotes(round, seats, votes);
    if (o.result === "passes") passes++;
    if (o.totals.yes + o.totals.no + o.totals.abstain !== houseSize()) errors.push(`${where}: votes do not add up`);
    for (const me of groups) for (const bar of Object.values(consequences(rules, round, me, votes, o.result, []).bars))
      if (!(bar.after >= 0 && bar.after <= 100)) errors.push(`${where}: a bar leaves the scale`);
  }
  console.log(`${where}: ${plays.length} combinations of votes played, the motion passes in ${passes}`);
}
function houseSize() { return elections.find((e) => e.id === session.election).totalSeats; }
for (const r of rules.rules) {
  if (!rules.bars[r.bar]) errors.push(`Rule ${r.id}: unknown bar ${r.bar}`);
  if (typeof r.change !== "number" || !r.reason) errors.push(`Rule ${r.id}: change or reason is missing`);
  for (const id of r.when.party ?? []) if (!groups.includes(id)) errors.push(`Rule ${r.id}: unknown party ${id}`);
}

const cell = (s) => String(s).replaceAll("|", "\\|").replaceAll("\n", " ");
writeFileSync("docs/CLAIMS_TO_CHECK.md",
  "# Historical claims to check before class use\n\nWritten by tools/check-data.mjs. Edit the data files, then run the script again.\n\n| Checked | Where | Claim | Source |\n|---|---|---|---|\n" +
  claims.map((c) => `| [ ] | ${c.map(cell).join(" | ")} |`).join("\n") + "\n");
console.log(`${claims.length} claims listed, ${missing} with [Fact missing], ${errors.length} errors`);
errors.forEach((e) => console.log("ERROR", e));
process.exitCode = errors.length ? 1 : 0;
