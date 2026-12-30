// The window with the results of all elections from 1919 to 1933: bars for one election, a table for all of them.
import { elections, party, tr, t, safe, rich, percent, footnotes, longDate, lang } from "./text.js";
import { select } from "../lib/d3.js";

// From left to right, the small parties at the end
const ORDER = ["KPD", "USPD", "SPD", "DDP", "Z", "BVP", "DVP", "DNVP", "NSDAP", "OTH"];
const view = { id: null, by: "votePercent" }; // which election, and votes or seats

// One line per party. The Wirtschaftspartei goes to the small parties, because only two years give it separate seats.
const rowsOf = (e) => ORDER.map((id) => {
  const r = e.results.find((x) => x.party === id);
  if (!r) return { id, votePercent: undefined, seats: undefined };
  const wp = e.results.find((x) => x.party === "WP");
  return id === "OTH" && e.smallPartiesPercent ? { id, votePercent: e.smallPartiesPercent, seats: r.seats + wp.seats } : { ...r, id };
});
const all = elections.map((e) => ({ ...e, rows: rowsOf(e) }));
const max = { votePercent: 45, seats: 300 };

const name = (id) => safe(tr(party[id], "short"));
const show = (n) => (n == null ? "–" : view.by === "seats" ? String(n) : percent(n));
const year = (e, long) => {
  const twice = all.filter((x) => x.date.slice(0, 4) === e.date.slice(0, 4)).length > 1;
  return twice ? new Date(`${e.date}T12:00`).toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { month: long ? "long" : "short", year: "numeric" }) : e.date.slice(0, 4);
};

export function resultsHtml(current) {
  view.id ??= current;
  const e = all.find((x) => x.id === view.id), before = all[all.indexOf(e) - 1], notes = footnotes();
  notes.mark(e.source); // the source of the numbers gets number 1
  const names = e.rows.filter((r) => r.runAs).map((r) => `${name(r.id)}: ${safe(tr(r, "runAs"))}${r.runAsSource ? notes.mark(r.runAsSource) : ""}`);
  const button = (attr, val, on, text) => `<button type="button" ${attr}="${val}" aria-pressed="${on}">${text}</button>`;
  return `<h2 id="sheet-title">${t("resultsTitle")}</h2><p class="lead">${t("resultsLead")}</p>
    <div class="years" role="group" aria-label="${t("resultsYear")}">${all.map((x) => button("data-election", x.id, x === e, year(x))).join("")}</div>
    <div class="result-head"><div><h3>${longDate(e.date)}: ${safe(tr(e, "title"))}</h3>
      <p class="small">${t("resultsNumbers", { seats: e.totalSeats, turnout: percent(e.turnoutPercent) })}${notes.mark(e.source)}</p></div>
      <div class="switch" role="group" aria-label="${t("resultsBy")}">${button("data-by", "votePercent", view.by === "votePercent", t("resultsVotes"))}${button("data-by", "seats", view.by === "seats", t("resultsSeats"))}</div></div>
    <div id="bars" role="img" aria-label="${safe(t("resultsChart", { date: longDate(e.date) }))}"></div>
    ${before ? `<p class="small key"><i></i>${t("resultsBefore", { year: year(before, true) })}</p>` : ""}
    <ul class="story">${e.facts.map((f) => `<li>${rich(tr(f))}${notes.mark(f.source)}</li>`).join("")}</ul>
    ${names.length ? `<p class="small">${t("resultsNames")} ${names.join("; ")}.</p>` : ""}${e.note ? `<p class="small">${safe(tr(e, "note"))}</p>` : ""}
    <h3>${t("resultsAll")} <small>(${t(view.by === "seats" ? "resultsSeats" : "resultsVotes")})</small></h3>
    <div class="wide"><table class="results"><thead><tr><th scope="col">${t("chamber")}</th>${all.map((x) => `<th scope="col" class="${x === e ? "now" : ""}">${year(x)}</th>`).join("")}</tr></thead>
      <tbody>${ORDER.map((id, i) => `<tr><th scope="row"><span class="chip" style="--c:${party[id].colour}">${name(id)}</span></th>${all.map((x) => `<td class="${x === e ? "now" : ""}">${show(x.rows[i][view.by])}</td>`).join("")}</tr>`).join("")}
      <tr class="sum"><th scope="row">${t(view.by === "seats" ? "resultsTotal" : "resultsTurnout")}</th>${all.map((x) => `<td class="${x === e ? "now" : ""}">${view.by === "seats" ? x.totalSeats : percent(x.turnoutPercent)}</td>`).join("")}</tr></tbody></table></div>
    <p class="small">${t("resultsDash")}</p>${notes.list()}`;
}

// Draws the bars with D3. A thin line marks the result of the election before.
export function drawResults() {
  const i = all.findIndex((x) => x.id === view.id), before = all[i - 1], width = (n) => `${Math.min(100, n / max[view.by] * 100)}%`;
  const row = select("#bars").selectAll("div").data(all[i].rows.map((r, k) => ({ ...r, old: before?.rows[k][view.by] }))).join("div").attr("class", "result");
  row.append("b").text((d) => tr(party[d.id], "short"));
  const track = row.append("span").attr("class", "lane");
  track.append("i").style("background", (d) => party[d.id].colour).style("width", (d) => width(d[view.by] ?? 0));
  track.filter((d) => d.old != null).append("u").style("left", (d) => width(d.old));
  row.append("strong").html((d) => show(d[view.by]));
}

// Reacts to a tap inside the window. Returns true if the window has to be drawn again.
export function chooseResult({ election, by }) {
  if (election) view.id = election;
  if (by) view.by = by;
  return !!(election || by);
}
