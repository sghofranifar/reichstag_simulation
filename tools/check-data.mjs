// Run with: node tools/check-data.mjs
// 1. Finds mistakes in the data files (unknown sources, seats that do not add up, unknown glossary terms).
// 2. Writes docs/CLAIMS_TO_CHECK.md, the list of historical claims for the teacher to check.
import { readFileSync, writeFileSync } from "node:fs";
import { countVotes, consequences, allowedVotes, VOTES } from "../js/rules.js";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const { sources } = read("data/sources.json"), { parties } = read("data/parties.json");
const { elections } = read("data/elections.json"), { terms } = read("data/glossary.json");
const session = read("data/sessions/session1.json"), rules = read("data/rules.json");
const ui = read("data/ui.json").texts, guide = read("data/guide.json");
const errors = [], claims = [];
let missing = 0;

const claim = (where, text, source, german = "") => {
  if (text.includes("[Fact missing]")) { missing++; claims.push([where, text, german, sources[source]?.url ?? "none yet"]); return; }
  if (!sources[source]) errors.push(`${where}: no valid source`);
  else if (!sources[source].consulted) errors.push(`${where}: source "${source}" was never opened`);
  for (const [, term] of `${text} ${german}`.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) if (!terms[term]) errors.push(`${where}: "${term}" is not in the glossary`);
  claims.push([where, text, german, sources[source]?.url ?? source]);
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
for (const ev of session.events) claim(`Event ${ev.date}`, ev.text, ev.source, ev.textDe);
for (const [id, box] of Object.entries(session.infoBoxes)) {
  for (const part of ["voters", "programme", "redLines", "negotiable", "priorities", "partners"])
    for (const f of box[part]) claim(`${id}, ${part}${f.inferred ? " (our interpretation)" : ""}`, f.text, f.source, f.textDe);
  claim(`${id}, extract`, `${box.extract.original} / ${box.extract.translation} (${box.extract.origin})`, box.extract.source);
}
for (const [name, t] of Object.entries(terms)) claim(`Glossary, ${name}`, t.text, t.source, t.textDe);

// The rounds: texts, votes and rules
const seats = Object.fromEntries(elections.find((e) => e.id === session.election).results.map((r) => [r.party, r.seats]));
const groups = parties.filter((p) => p.playedBy === "group").map((p) => p.id);
for (const round of session.rounds) {
  const where = `Round "${round.title}"`;
  claim(`${where}, motion`, round.motion, round.motionSource, round.motionDe);
  round.situation.forEach((f) => claim(`${where}, situation`, f.text, f.source, f.textDe));
  round.history.facts.forEach((f) => claim(`${where}, history`, f.text, f.source, f.textDe));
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
    claim(`${where}, party line of ${id}`, `${round.positions[id].line}. ${round.positions[id].reason}`, round.history.source, round.positions[id].reasonDe);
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

// Language check: every English text needs a German twin, and both must follow the house style
const PAIRS = ["text", "reason", "question", "answer", "name", "low", "high", "label", "title", "period", "motion", "origin", "prompts", "speechStarters", "speechNotes", "intro", "stepsTitle", "faqTitle", "note"];
const style = (where, text, german) => {
  if (/\u2014/.test(text)) errors.push(`${where}: em dash`);
  if (german && /["\u201D]/.test(text)) errors.push(`${where}: German quotation marks look like „this“`);
  if (!german && /[„“]/.test(text)) errors.push(`${where}: English quotation marks look like "this"`);
};
const walk = (node, path) => {
  if (!node || typeof node !== "object") return;
  for (const [key, val] of Object.entries(node)) {
    if (key.startsWith("_")) continue;
    if (PAIRS.includes(key) && !Array.isArray(node)) {
      const de = node[`${key}De`];
      if (!de || JSON.stringify(de).length < 3 && JSON.stringify(val).length > 2) errors.push(`${path}.${key}: German text is missing`);
      else if (Array.isArray(val) && val.length !== de.length) errors.push(`${path}.${key}: German list has another length`);
      [val].flat().forEach((x) => typeof x === "string" && style(`${path}.${key}`, x, false));
      [de].flat().forEach((x) => typeof x === "string" && style(`${path}.${key}De`, x, true));
    }
    walk(val, `${path}.${key}`);
  }
};
for (const [name, data] of Object.entries({ session, rules, guide, sources, terms })) walk(data, name);
for (const [key, x] of Object.entries(ui)) {
  if (!x.en || !x.de) errors.push(`ui.${key}: one language is missing`);
  else { style(`ui.${key}`, x.en, false); style(`ui.${key}`, x.de, true);
    const slots = (y) => (y.match(/\{\w+\}/g) ?? []).sort().join(); if (slots(x.en) !== slots(x.de)) errors.push(`ui.${key}: the words in {braces} differ`); }
}

const cell = (s) => String(s).replaceAll("|", "\\|").replaceAll("\n", " ");
writeFileSync("docs/CLAIMS_TO_CHECK.md",
  "# Historical claims to check before class use\n\nWritten by tools/check-data.mjs. Edit the data files, then run the script again.\n\n| Checked | Where | English | German | Source |\n|---|---|---|---|---|\n" +
  claims.map((c) => `| [ ] | ${c.map(cell).join(" | ")} |`).join("\n") + "\n");
console.log(`${claims.length} claims listed, ${missing} with [Fact missing], ${errors.length} errors`);
errors.forEach((e) => console.log("ERROR", e));
process.exitCode = errors.length ? 1 : 0;
