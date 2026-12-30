// The course of the round: phases, buttons, panels. The pictures are in chamber3d.js and chamber2d.js,
// the game logic is in rules.js, the minutes in minutes.js, and all texts are in the files in /data.
import { session, round, rounds, openRound, infoBoxes, seats, totalSeats, partyIn, rules, guide, parties, party, election, result, sources, terms, safe, rich, value, percent, footnotes, sourceLink, VOTE_SIGNS, t, tr, lang, setLang, shortName, longDate } from "./text.js";
import * as minutes from "./minutes.js";
import { layoutSeats } from "./seats.js";
import { allowedVotes, countVotes, consequences, VOTES } from "./rules.js";
import { createPlan } from "./chamber2d.js";
import { resultsHtml, drawResults, chooseResult } from "./results.js";
import { select } from "../lib/d3.js";

const $ = (id) => document.getElementById(id);
const groups = parties.filter((p) => round.positions[p.id]).map((p) => p.id); // the parties that students play in this round
const majority = Math.floor(totalSeats / 2) + 1;
const layout = layoutSeats(Object.entries(seats).map(([id, n]) => ({ party: id, seats: n })));
const colours = Object.fromEntries(parties.map((p) => [p.id, p.colour]));

// ---- What this iPad remembers. Stored only on this device, without names. ----
const KEY = round.number === 1 ? "reichstag-1928-round1" : `reichstag-${round.id}`; // every round is saved on its own
const fresh = () => ({ party: null, phase: "start", goal: null, deals: {}, speech: "", votes: {}, answers: {}, log: null });
let state = fresh();
try { state = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { /* storage is switched off: play without saving */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* see above */ } };

// Flat or 3D, high or low quality: the same for all rounds
const VIEW_KEY = "reichstag-view";
const look = { flat: !!state.flat, low: !!state.low };
try { Object.assign(look, JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}")); } catch { /* see above */ }
const saveLook = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(look)); } catch { /* see above */ } };

const PHASES = ["chamber", "situation", "talks", "speech", "vote", "effects", "history", "evaluation"];
const AFTER_VOTE = PHASES.indexOf("effects");
const known = ["start", "done", ...PHASES];
if (!known.includes(state.phase) || (state.phase !== "start" && !groups.includes(state.party))) state = fresh();
if (state.party && !minutes.find(state.log)) state.log = minutes.begin(round.id, state.party);
const log = (entry) => minutes.add(state.log, entry);

// ---- The two pictures of the chamber ----
const plan = createPlan(document.querySelector("#plan svg"), layout, colours, shortName, (id) => openPeek(id));
let chamber = null; // stays empty if this device cannot draw 3D
const both = (action) => { action(plan); if (chamber) action(chamber); };

for (const b of layout.blocks) {
  const plate = document.createElement("button");
  plate.className = "plate"; plate.dataset.plate = b.party; plate.style.setProperty("--c", colours[b.party]);
  plate.innerHTML = `<i></i><b></b><span>${b.seats}</span>`;
  $("plates").append(plate);
}
const plates = [...document.querySelectorAll(".plate")];

// Puts the name plates above their blocks and pushes them up where they would overlap.
function placePlates() {
  const placed = [], css = getComputedStyle($("panel")), review = document.body.classList.contains("review");
  const side = innerWidth >= 900 && !$("panel").hidden && !review;
  const w = side ? innerWidth - parseFloat(css.width) - 24 : innerWidth, bottom = side || review || $("panel").hidden ? innerHeight : innerHeight * 0.4;
  const list = plates.map((el) => ({ el, ...chamber.screenPoint(el.dataset.plate), w: el.offsetWidth + 8, h: el.offsetHeight + 6 }))
    .sort((a, b) => b.w - a.w || a.x - b.x);
  for (const p of list) {
    const x = Math.max(p.w / 2 + 4, Math.min(w - p.w / 2 - 4, p.x));
    let y = p.y;
    for (let again = true, n = 0; again && n < 12; n++) {
      again = false;
      for (const q of placed) if (Math.abs(q.x - x) < (q.w + p.w) / 2 && Math.abs(q.y - y) < p.h) { y = q.y - p.h; again = true; }
    }
    placed.push({ x, y, w: p.w });
    p.el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
    p.el.style.setProperty("--line", `${Math.min(150, Math.max(10, p.y - y + 26)).toFixed(0)}px`);
    p.el.style.visibility = p.visible && y > 104 && y < bottom && Math.abs(x - p.x) < 60 ? "" : "hidden";
  }
}

// ---- The bar with the majority line, drawn with D3 ----
function drawCounter(title, parts, total, line, text) {
  $("counter").hidden = false;
  if (!$("counter").firstChild) $("counter").innerHTML = '<div class="row"><b></b><span></span></div><div class="track"><div class="fill"></div><i></i></div>';
  const box = select("#counter");
  box.select("b").text(title); box.select(".row span").text(text);
  box.select(".track > i").style("display", line ? null : "none").style("left", `${line / total * 100}%`).attr("data-n", line);
  box.select(".fill").selectAll("div").data(parts, (d) => d.id).join((enter) => enter.append("div").style("width", "0%"))
    .attr("class", (d) => d.kind ?? "").style("background", (d) => d.colour ?? null).text((d) => (d.n / total > 0.045 ? d.label : "")).order()
    .transition().duration(700).style("width", (d) => `${d.n / total * 100}%`);
}
const showSeats = (chosen) => {
  const sum = chosen.reduce((n, p) => n + seats[p], 0);
  drawCounter(t("nSeats", { n: sum }), layout.blocks.filter((b) => chosen.includes(b.party)).map((b) => ({ id: b.party, n: b.seats, label: shortName(b.party), colour: colours[b.party] })),
    totalSeats, majority, sum >= majority ? t("half", { n: totalSeats }) : t("missingSeats", { n: majority - sum }));
};
const showTotals = (n, sum) => drawCounter(t("totals", n),
  VOTES.filter((v) => n[v]).sort((a, b) => "yan".indexOf(a[0]) - "yan".indexOf(b[0])).map((v) => ({ id: v, n: n[v], label: `${VOTE_SIGNS[v]} ${n[v]}`, kind: v })),
  sum, 0, t(n.yes > n.no ? "passes" : "fails"));

// ---- Building blocks for the panel ----
const chip = (id) => `<span class="chip" style="--c:${colours[id]}">${safe(shortName(id))}</span>`;
const next = (label, id = "next") => `<button class="go" id="${id}" type="button">${label}</button>`;
const facts = (heading, list, notes, kind = "") => `<section class="facts ${kind}"><h3>${heading}</h3><ul>${list.map((f) =>
  `<li>${rich(tr(f))}${notes.mark(f.source)}${f.inferred ? ` <em class="ours">${t("interpretation")}</em>` : ""}</li>`).join("")}</ul></section>`;

function infoBox(id) {
  const p = partyIn(id), box = infoBoxes[id], r = result[id], notes = footnotes(), de = lang === "de";
  const small = r.votePercent === null ? election.smallPartiesPercent : null; // the source counts WP and Others together
  const head = `<header class="party-head" style="--c:${p.colour}"><h2>${safe(shortName(id))}</h2><p><span lang="${de ? "de" : "en"}">${safe(de ? p.nameDe : p.nameEn)}</span><br><span lang="${de ? "en" : "de"}">${safe(de ? p.nameEn : p.nameDe)}</span></p>
    <dl><div><dt>${t("seatsLabel")}</dt><dd>${value(seats[id])}${notes.mark(round.groupsSource ?? r.source ?? election.source)}</dd></div><div><dt>${t("voteShare", { year: election.date.slice(0, 4) })}</dt><dd>${percent(small ?? r.votePercent)}${notes.mark(r.source ?? election.source)}${small ? ` <small>${t("smallParties")}</small>` : ""}</dd></div></dl></header>`;
  if (!box) return `${head}<p>${p.note ? safe(tr(p, "note")) : ""}</p><p>${t("noBox")}</p>${notes.list()}`;
  const x = box.extract, english = x && `<p lang="en">${rich(x.translation)}</p>`;
  return `${head}
    ${facts(t("redLines"), box.redLines, notes, "red")}${facts(t("negotiable"), box.negotiable, notes, "open")}
    ${["priorities", "partners", "programme", "voters"].map((k) => facts(t(k), box[k], notes)).join("")}
    ${x ? `<figure><blockquote lang="de">${rich(x.original)}</blockquote>${de ? `<details class="sources"><summary>${t("translation")}</summary>${english}</details>` : english}
    <figcaption>${rich(tr(x, "origin"))}${notes.mark(x.source)}</figcaption></figure>` : `<p class="small">${rich(tr(box.noExtract))}${notes.mark(box.noExtract.source)}</p>`}${notes.list()}`;
}

const voteButtons = (id) => `<div class="votes" role="group" aria-label="${safe(t("voteOf", { party: shortName(id) }))}">${["yes", "abstain", "no"].map((v) => {
  const ok = allowedVotes(round, id).includes(v);
  return `<button type="button" class="${v}" data-vote="${v}" data-of="${id}" aria-pressed="${state.votes[id] === v}" ${ok ? "" : `disabled title="${t("againstLine")}"`}>${VOTE_SIGNS[v]} ${t(v)}</button>`;
}).join("")}</div>`;

const outcome = () => countVotes(round, seats, state.votes);
const deals = () => Object.entries(state.deals).filter(([, vote]) => vote).map(([partner, vote]) => ({ partner, vote }));
const effects = () => consequences(rules, round, state.party, state.votes, outcome().result, deals());
const wordCount = (text) => (text.trim() ? text.trim().split(/\s+/).length : 0);
const ruleOf = (id) => rules.rules.find((r) => r.id === id);
const historySplit = Object.fromEntries(Object.entries(round.history.votes).map(([id, v]) => [id, v]));

// Moves the camera. It waits one moment, until the panel and the counter have their final size.
let flown = null;
function fly(...view) { flown = view; requestAnimationFrame(() => { updateInsets(); chamber?.flyTo(...flown); }); }

// ---- The phases. Each one fills the panel and tells the chamber what to show. ----
const PROMISE = { yes: "willYes", no: "willNo", abstain: "willAbstain" }, MAY = { yes: "voteYes", no: "voteNo", abstain: "voteAbstain" };
const monthYear = (iso) => new Date(`${iso}T12:00`).toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { month: "long", year: "numeric" });
const roundName = (r) => `${safe(tr(r, "short"))}, ${r.date.slice(0, 4)}`;
const signed = (n) => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
const screens = {
  chamber() {
    both((c) => { c.clearVotes(); c.highlight([state.party]); }); fly("party", state.party);
    showSeats([state.party]);
    return `<p class="lead">${t("chamberLead")}</p>${infoBox(state.party)}${next(t("toSituation"))}`;
  },
  situation() {
    both((c) => { c.clearVotes(); c.highlight(); }); fly("overview"); $("counter").hidden = true;
    const notes = footnotes();
    return `<h2>${safe(tr(round, "title"))}</h2><p class="date">${longDate(round.date)}</p>
      <ul class="story">${round.situation.map((f) => `<li>${rich(tr(f))}${notes.mark(f.source)}</li>`).join("")}</ul>
      <p class="motion"><b>${t("motion")}</b>${rich(tr(round, "motion"))}${notes.mark(round.motionSource)}</p>
      <h3>${t("goalQuestion")}</h3>
      <div class="choices">${rules.goals.map((g) => `<button type="button" data-goal="${g.id}" aria-pressed="${state.goal === g.id}">${safe(tr(g))}</button>`).join("")}</div>
      ${notes.list()}${next(t("toTalks"))}`;
  },
  talks() {
    fly("overview"); showDeals();
    return `<h2>${t("talks")}</h2><p class="lead">${t("talksLead")}</p>
      <p class="own">${chip(state.party)} ${t("canVote", { party: "" }).trim()} ${allowedVotes(round, state.party).map((v) => `<b>${t(MAY[v])}</b>`).join(` ${t("or")} `)}. <small>${safe(tr(round.positions[state.party], "reason"))}</small></p>
      <h3>${t("promised")}</h3>
      <div class="deals">${groups.filter((p) => p !== state.party).map((p) => `<div>${chip(p)}<span class="n">${t("nSeats", { n: seats[p] })}</span>
        <select data-deal="${p}" aria-label="${safe(t("dealWith", { party: shortName(p) }))}"><option value="">${t("noDeal")}</option>${allowedVotes(round, p).map((v) =>
          `<option value="${v}" ${state.deals[p] === v ? "selected" : ""}>${t(PROMISE[v])}</option>`).join("")}</select></div>`).join("")}</div>
      ${next(t("toSpeech"))}`;
  },
  speech() {
    both((c) => { c.clearVotes(); c.highlight([state.party]); }); fly("speaker"); chamber?.speaker(colours[state.party]); $("counter").hidden = true;
    const note = tr(round, "speechNotes")[state.party];
    return `<h2>${t("speechTitle")}</h2><p class="lead">${t("speechLead")}</p>
      ${note ? `<p class="rule">${safe(note)}</p>` : ""}
      <div class="starters">${tr(round, "speechStarters").map((s) => `<button type="button" data-starter="${safe(s)}">${safe(s)}</button>`).join("")}</div>
      <label for="speech">${t("speech")}</label><textarea id="speech" rows="8">${safe(state.speech)}</textarea><p id="words" class="small"></p>
      <button class="second" id="deliver" type="button">${t("deliver")}</button>${next(t("toVote"))}`;
  },
  vote() {
    both((c) => { c.clearVotes(); c.highlight(); }); fly("vote"); $("counter").hidden = true;
    return `<h2>${t("voteTitle")}</h2><p class="motion">${rich(tr(round, "motion"))}</p><h3>${t("yourVote")}</h3>
      <div class="ballot">${chip(state.party)}${voteButtons(state.party)}</div>
      <h3>${t("othersVote")}</h3>
      ${groups.filter((p) => p !== state.party).map((p) => `<div class="ballot">${chip(p)}${voteButtons(p)}</div>`).join("")}
      <button class="second" id="fill" type="button">${t("fill")}</button>
      <p class="small">${t("voteNote", { parties: Object.keys(round.appVotes).map((p) => safe(shortName(p))).join(", ") })}</p>${next(t("call"), "call")}`;
  },
  effects() {
    const o = outcome(), e = effects(), goal = rules.goals.find((g) => g.id === state.goal), bar = e.bars[goal?.bar];
    both((c) => { c.highlight(); c.showVotes(o.perParty); }); fly("vote"); showTotals(o.totals, totalSeats);
    const after = round.aftermath?.[o.result], notes = footnotes();
    const way = bar ? Math.sign(bar.after - bar.before) * goal.direction : 0;
    return `<h2>${t(o.result)}</h2><p class="lead">${t("totals", o.totals)}.</p>
      ${after ? `<p class="motion">${rich(tr(after))}${notes.mark(after.source)}</p>` : ""}
      ${goal ? `<p class="own">${t("yourGoal")} <b>${safe(tr(goal))}</b>. ${t(way > 0 ? "goalTowards" : way < 0 ? "goalAway" : "goalSame")}</p>` : ""}
      ${Object.entries(rules.bars).map(([id, b]) => {
        const v = e.bars[id], own = e.steps.filter((s) => s.bar === id), d = v.after - v.before;
        return `<section class="bar"><h3>${safe(tr(b, "name"))}${b.scope === "party" ? ` <small>${safe(shortName(state.party))}</small>` : ""}<span>${v.before} → <b>${v.after}</b></span></h3>
          <div class="meter ${d < 0 ? "down" : "up"}" style="--from:${v.before}%;--to:${v.after}%"><i></i></div><p class="ends"><span>${safe(tr(b, "low"))}</span><span>${safe(tr(b, "high"))}</span></p>
          <ul>${own.length ? own.map((s) => `<li><b>${signed(s.change)}</b><span>${safe(tr(ruleOf(s.rule), "reason"))}${s.party && s.party !== state.party ? ` <small>(${safe(shortName(s.party))})</small>` : ""}</span></li>`).join("") : `<li><b>0</b><span>${t("noRule")}</span></li>`}</ul></section>`;
      }).join("")}
      <p class="rule">${safe(tr(rules, "label"))}. ${t("ruleNote")}</p>${notes.list()}${next(t("toHistory"))}`;
  },
  history() {
    both((c) => { c.highlight(); c.showVotes(historySplit); }); fly("vote");
    const h = round.history, sum = h.totals.yes + h.totals.no + h.totals.abstain, notes = footnotes(), mine = outcome();
    showTotals(h.totals, sum);
    const word = (v) => VOTES.filter((x) => v[x]).map((x) => `${v[x]} ${VOTE_SIGNS[x]}`).join(", ") || `<small>${t("absent")}</small>`;
    const later = session.events.filter((x) => x.date > round.date);
    return `<h2>${t("historyTitle")}</h2><p class="lead">${t("historyLead", { date: longDate(round.date) })}</p>
      <ul class="story">${h.facts.map((f) => `<li>${rich(tr(f))}${notes.mark(f.source)}</li>`).join("")}</ul>
      <table><thead><tr><th scope="col">${t("chamber")}</th><th scope="col">${t("yourVote")}</th><th scope="col">${round.date.slice(0, 4)}${notes.mark(h.source)}</th></tr></thead><tbody>${layout.blocks.map((b) =>
        `<tr><th scope="row">${chip(b.party)}</th><td>${word(mine.perParty[b.party])}</td><td>${word(h.votes[b.party])}</td></tr>`).join("")}
        <tr class="sum"><th scope="row">${t("result")}</th><td>${t(`${mine.result}Short`)}</td><td>${t(h.totals.yes > h.totals.no ? "passesShort" : "failsShort")}</td></tr></tbody></table>
      <p class="small">${t("legend")}</p>
      <button class="second" id="replay" type="button">${t("replay")}</button>
      <details class="sources"><summary>${t("later", { date: monthYear(later.at(-1).date) })}</summary><ol class="events">${later.map((x) => `<li><b>${longDate(x.date)}</b> ${rich(tr(x))}${notes.mark(x.source)}</li>`).join("")}</ol></details>
      ${notes.list()}${next(t("toEvaluation"))}`;
  },
  evaluation() {
    both((c) => { c.clearVotes(); c.highlight(); }); fly("intro"); $("counter").hidden = true;
    const used = [...new Set(effects().steps.map((s) => s.rule))].map(ruleOf);
    return `<h2>${t("evaluationTitle")}</h2><p class="lead">${t("evaluationLead")}</p>
      ${rules.evaluation.map((q, i) => `<div class="question"><label for="q-${q.id}">${i + 1}. ${safe(tr(q, "question"))}</label>
        ${q.prompts.length ? `<p class="small">${t("think")} ${tr(q, "prompts").map(safe).join(", ")}</p>` : ""}
        ${q.pickRule ? `<select id="pick" aria-label="${t("ruleLabel")}"><option value="">${t("chooseRule")}</option>${used.map((r) => `<option value="${r.id}" ${state.answers.pick === r.id ? "selected" : ""}>${safe(tr(rules.bars[r.bar], "name"))} ${signed(r.change)}: ${safe(tr(r, "reason"))}</option>`).join("")}</select>` : ""}
        <textarea id="q-${q.id}" data-answer="${q.id}" rows="4">${safe(state.answers[q.id] ?? "")}</textarea></div>`).join("")}
      ${next(t("finish", { n: round.number }))}`;
  },
  done() {
    both((c) => { c.clearVotes(); c.highlight(); }); fly("overview"); $("counter").hidden = true;
    const following = rounds[rounds.indexOf(round) + 1];
    return `<h2>${t("doneTitle", { n: round.number })}</h2><p class="lead">${t(following ? "doneLead" : "doneLast")}</p>
      ${following ? `<button class="second" data-round="${following.id}" type="button">${t("nextRound", { round: roundName(following) })}</button>` : ""}
      <button class="second" id="minutes-button-2" type="button">${t("minutes")}</button>
      <button class="second" id="back" type="button">${t("backToEvaluation")}</button>${next(t("reset"), "reset")}
      <p class="small">${t("resetNote")}</p>`;
  }
};

// The agreements light up in the chamber while the groups talk
function showDeals() {
  const own = [state.party, ...deals().map((d) => d.partner)];
  both((c) => { c.clearVotes(); c.highlight(own); }); showSeats(own);
}

// What still has to be done before the next phase? An empty text means: nothing.
function missingStep() {
  if (state.phase === "situation" && !state.goal) return t("needGoal");
  if (state.phase === "speech" && wordCount(state.speech) < 20) return t("needWords");
  if (state.phase === "vote" && groups.some((p) => !state.votes[p])) return t("needVotes");
  if (state.phase === "evaluation" && (!state.answers.pick || rules.evaluation.some((q) => wordCount(state.answers[q.id] ?? "") < 5))) return t("needAnswers");
  return "";
}

// Writes into the minutes what a group has finished when it leaves a phase
function logPhase() {
  const once = (type, entry) => { const old = minutes.last(state.log, type); if (!old || Object.entries(entry).some(([k, v]) => JSON.stringify(old[k]) !== JSON.stringify(v))) log({ type, ...entry }); };
  if (state.phase === "situation") once("goal", { goal: state.goal });
  if (state.phase === "speech") once("speech", { text: state.speech.trim() });
  if (state.phase === "vote") {
    const o = outcome(), e = effects();
    log({ type: "vote", perParty: o.perParty, totals: o.totals, result: o.result, agreements: e.outcome.map(({ partner, vote, state: s }) => ({ partner, vote, state: s })) });
    log({ type: "effects", bars: e.bars, steps: e.steps.map(({ rule, bar, change }) => ({ rule, bar, change })) });
  }
  if (state.phase === "effects") once("history", {});
  if (state.phase === "evaluation") {
    const { pick, ...answers } = state.answers;
    once("answers", { pick, answers }); minutes.finish(state.log);
  }
}

// ---- Going back. After the vote, everything before it is closed. ----
const voted = () => !!minutes.last(state.log, "vote");
const reached = () => (state.phase === "done" ? PHASES.length : Math.max(state.furthest ?? 0, PHASES.indexOf(state.phase)));
const canGoTo = (i) => state.phase !== "start" && i !== PHASES.indexOf(state.phase) && i <= reached() && i < PHASES.length && (!voted() || i >= AFTER_VOTE);

// ---- Showing a phase ----
let peek = null; // another party's info box, opened by tapping on the chamber
function show(keepScroll) {
  const start = state.phase === "start", panel = $("panel"), top = panel.scrollTop;
  document.body.dataset.phase = state.phase; document.body.classList.remove("speaking", "review");
  $("start").hidden = !start; panel.hidden = start; $("caption").hidden = true;
  state.furthest = start ? 0 : reached();
  if (state.phase !== "speech") chamber?.speaker(null);
  if (start) {
    $("counter").hidden = true; both((c) => { c.clearVotes(); c.highlight(); }); fly("intro");
  } else {
    panel.innerHTML = screens[state.phase]();
    panel.scrollTop = keepScroll ? top : 0;
    if (!keepScroll) { panel.classList.remove("enter"); void panel.offsetWidth; panel.classList.add("enter"); }
    if (state.phase === "speech") countWords();
  }
  drawSteps(); save();
}
function drawSteps() {
  const now = PHASES.indexOf(state.phase);
  $("steps").innerHTML = PHASES.map((id, i) => `<li class="${i <= reached() ? "past" : ""}"><button type="button" data-go="${id}" ${i === now ? 'aria-current="step"' : ""} ${canGoTo(i) || i === now ? "" : "disabled"}>${t(id)}</button></li>`).join("");
}
function go(phase) { peek = null; state.phase = phase; show(); }

function openPeek(id, again) {
  if (state.phase === "start" || document.body.classList.contains("review")) return;
  peek = id;
  if (!again) {
    if (id !== state.party && !minutes.last(state.log, "read", (e) => e.party === id)) log({ type: "read", party: id });
    both((c) => c.highlight([id])); fly("party", id);
  }
  $("panel").innerHTML = `<button class="second" id="unpeek" type="button">${t("backTo", { phase: t(state.phase === "done" ? "round" : state.phase) })}</button>${infoBox(id)}`;
  if (!again) $("panel").scrollTop = 0;
}

// The four rounds from 1928 to 1932. Changing the round loads the page again, because every round has its own seats.
const roundButtons = () => `<div class="rounds" role="group" aria-label="${t("roundsLabel")}">${rounds.map((r) =>
  `<button type="button" data-round="${r.id}" aria-pressed="${r === round}"><b>${monthYear(r.date)}</b><span>${safe(tr(r, "short"))}</span></button>`).join("")}</div>`;

// ---- The fixed texts of the page, drawn again after a change of language ----
function drawFrame() {
  document.title = t("title");
  $("start").innerHTML = `<div class="title"><h1 id="start-title">${t("title")}</h1><p>${t("startLead", { n: totalSeats })}</p>${roundButtons()}</div>
  <div class="cards" style="--n:${groups.length}">${groups.map((id, i) => `<button type="button" data-choose="${id}" style="--c:${colours[id]};--i:${i}"><b>${safe(shortName(id))}</b><span lang="${lang}">${safe(lang === "de" ? partyIn(id).nameDe : partyIn(id).nameEn)}</span><strong>${seats[id]}<small> ${t("seats")}</small></strong></button>`).join("")}</div>`;
  $("guide-button").innerHTML = `<i aria-hidden="true">?</i>${t("guide")}`; $("results-button").textContent = t("results"); $("minutes-button").textContent = t("minutes");
  $("brand").innerHTML = `Reichstag <span>${round.date.slice(0, 4)}</span>`; $("options-button").textContent = t("options");
  $("steps").setAttribute("aria-label", t("stepsLabel")); $("counter").setAttribute("aria-label", t("counterLabel"));
  document.querySelector("#plan svg").setAttribute("aria-label", t("planLabel")); document.querySelectorAll(".lang").forEach((x) => x.setAttribute("aria-label", t("language")));
  document.querySelectorAll("[data-lang]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.lang === lang));
  plates.forEach((x) => { x.querySelector("b").textContent = shortName(x.dataset.plate); });
  plan.rename();
}
const languageSwitch = () => `<div class="lang" role="group" aria-label="${t("language")}">${["de", "en"].map((l) => `<button type="button" data-lang="${l}" lang="${l}" aria-label="${l === "de" ? "Deutsch" : "English"}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join("")}</div>`;

// ---- Large windows: the guide, the minutes and the election results ----
let sheet = null, chosen = null; // which window is open, and which minutes are shown
function openSheet(kind) {
  sheet = kind; $("sheet").dataset.kind = kind;
  const top = $("sheet").scrollTop, was = $("sheet").open;
  $("sheet").innerHTML = `<div class="bar-top">${languageSwitch()}<button type="button" class="x" data-shut>${t("close")}</button></div>${{ guide: guideHtml, minutes: minutesHtml, results: () => resultsHtml(election.id) }[kind]()}`;
  if (kind === "results") drawResults();
  if (!was) $("sheet").showModal();
  $("sheet").scrollTop = was ? top : 0;
}
function guideHtml() {
  const now = PHASES.indexOf(state.phase);
  return `<h2 id="sheet-title">${safe(tr(guide, "title"))}</h2>${tr(guide, "intro").map((x) => `<p>${safe(x)}</p>`).join("")}
    <h3>${safe(tr(guide, "stepsTitle"))}</h3><ol class="guide">${PHASES.map((id, i) => `<li class="${i === now ? "now" : ""}"><b>${t(id)}</b><p>${safe(tr(guide.steps[id]))}</p>
      ${i === now ? `<em>${t("here")}</em>` : canGoTo(i) ? `<button type="button" class="see" data-go="${id}">${t("goBack")}</button>` : voted() && i < AFTER_VOTE && state.phase !== "start" ? `<em class="shut">${t("closedStep")}</em>` : ""}</li>`).join("")}</ol>
    <h3>${safe(tr(guide, "faqTitle"))}</h3>${guide.faq.map((f) => `<details class="faq"><summary>${safe(tr(f, "question"))}</summary><p>${safe(tr(f, "answer"))}</p></details>`).join("")}`;
}
const framed = self !== top; // inside another page, browsers block files and printing
function minutesHtml() {
  const list = minutes.all(), m = minutes.find(chosen) ?? minutes.find(state.log) ?? list[0];
  chosen = m?.id ?? null;
  const open = framed ? "" : `<label class="file">${t("openFile")}<input type="file" id="open-minutes" accept=".json,application/json" multiple></label>`;
  if (!m) return `<h2 id="sheet-title">${t("minutes")}</h2><p>${t("minutesNone")}</p>${open}`;
  return `<div class="tools"><h2 id="sheet-title" class="hide">${t("minutes")}</h2>
      ${list.length > 1 ? `<select id="choose-minutes" aria-label="${t("minutesChoose")}">${list.map((x) => `<option value="${safe(x.id)}" ${x.id === m.id ? "selected" : ""}>${safe(minutes.label(x))}</option>`).join("")}</select>` : ""}
      <div class="buttons">${framed ? "" : `<button type="button" id="save-minutes">${t("saveFile")}</button><button type="button" id="print-minutes">${t("print")}</button>`}<button type="button" id="copy-minutes">${t("copy")}</button>${open}</div>
      <p class="small">${t(framed ? "minutesFramed" : "minutesHint")}</p><p class="hint" id="file-hint" role="alert" hidden></p></div>
    ${minutes.toHtml(m, true)}${m.id === state.log && state.phase !== "done" ? "" : `<button type="button" class="second" id="delete-minutes">${t("delete")}</button>`}`;
}

// Shows one entry of the minutes in the chamber: a speech, a vote or the real vote
function replay(index) {
  const m = minutes.find(chosen), e = m?.entries[index];
  if (!e) return;
  const d = minutes.describe(m, e), num = (n) => Math.max(0, Number(n) || 0), text = d.quote;
  $("sheet").close(); $("counter").hidden = true;
  document.body.classList.toggle("speaking", !!text); document.body.classList.add("review");
  $("caption").hidden = false;
  $("caption").innerHTML = `<p class="who">${chip(m.party)}</p><p class="${text ? "said" : "vote-line"}">${safe(text ? d.lines[0] : d.head)}</p><button class="second" id="end-review" type="button">${t("backToMinutes")}</button>`;
  if (text) { both((c) => { c.clearVotes(); c.highlight([m.party]); }); chamber?.speaker(colours[m.party]); return fly("speaker"); }
  chamber?.speaker(null);
  const split = e.type === "history" ? minutes.roundOf(m).history.votes : Object.fromEntries(Object.entries(e.perParty ?? {}).map(([id, v]) => [id, { yes: num(v?.yes), no: num(v?.no), abstain: num(v?.abstain) }]));
  both((c) => { c.highlight(); c.showVotes(split); }); fly("vote");
}

// Tells the chamber which parts of the window are covered, so that the panel never hides it
function updateInsets() {
  const box = (id) => $(id).getBoundingClientRect(), top = box("top").bottom;
  if (!$("caption").hidden) return chamber?.setInsets({ left: 0, right: 0, top, bottom: innerHeight - box("caption").top });
  if (state.phase === "start") return chamber?.setInsets({ left: 0, right: 0, top: document.querySelector(".title").getBoundingClientRect().bottom, bottom: innerHeight - document.querySelector(".cards").getBoundingClientRect().top });
  const upright = innerWidth < 900, cover = upright ? innerHeight - box("panel").top : 0;
  const counter = $("counter").hidden ? 0 : box("counter").height + 14;
  chamber?.setInsets({ left: 0, right: upright ? 0 : innerWidth - box("panel").left, top, bottom: cover + counter });
}

function countWords() { const n = wordCount(state.speech); $("words").textContent = n === 1 ? t("word") : t("words", { n }); }

function pop(title, html, language = lang) {
  $("pop").innerHTML = `<h2 id="pop-title" lang="${language}">${safe(title)}</h2>${html}<button class="second" data-close type="button">${t("close")}</button>`;
  if (!$("pop").open) $("pop").showModal();
}

function applyView() {
  const flat = look.flat || !chamber;
  $("plan").hidden = !flat; $("stage").hidden = flat; $("plates").hidden = flat; document.body.classList.toggle("flat", flat);
  chamber?.run(!flat); chamber?.setQuality(look.low ? "low" : "high");
}
function openOptions() {
  const flat = look.flat || !chamber;
  pop(t("options"), `<h3>${t("roundsLabel")}</h3>${roundButtons()}<p class="small">${t("roundsNote")}</p>${chamber ? `<button class="second" id="view-button" type="button">${t(flat ? "to3d" : "to2d")}</button>` : ""}
    ${flat ? "" : `<button class="second" id="quality-button" type="button">${t(look.low ? "toHigh" : "toLow")}</button>`}
    ${state.phase === "start" ? "" : `<button class="second" id="reset" type="button">${t("reset")}</button><p class="small">${t("resetNote")}</p>`}`);
}

// Two taps for everything that cannot be undone
let armed = null;
function sure(button, text) {
  if (armed?.button === button && Date.now() - armed.at < 5000) { armed = null; return true; }
  armed = { button, at: Date.now() }; button.textContent = text; return false;
}

// ---- One listener for all taps ----
document.addEventListener("click", async (event) => {
  const b = event.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.lang) {
    if (d.lang === lang) return;
    setLang(d.lang); drawFrame();
    if ($("sheet").open) openSheet(sheet);
    if (state.phase !== "start") { if (peek) { openPeek(peek, true); drawSteps(); } else show(true); }
    return;
  }
  if (d.term) return pop(d.term, `<p>${rich(terms[d.term] ? tr(terms[d.term]) : "[Fact missing]")}</p>${terms[d.term] ? `<p class="small">${t("source")}: ${sourceLink(terms[d.term].source)}</p>` : ""}`, "de");
  if (d.source) return pop(t("source"), `<p>${sourceLink(d.source)}</p>`);
  if ("close" in d) return $("pop").close();
  if ("shut" in d) return $("sheet").close();
  if (d.round) return d.round === round.id ? $("pop").close() : openRound(d.round);
  if (chooseResult(d)) { openSheet("results"); $("sheet").querySelector(d.by ? `[data-by="${d.by}"]` : `[data-election="${d.election}"]`).focus({ preventScroll: true }); return; }
  if (d.see) return replay(Number(d.see));
  if (d.go) { if (canGoTo(PHASES.indexOf(d.go))) { $("sheet").close(); go(d.go); } return; }
  if (d.choose) { state = { ...fresh(), party: d.choose, log: minutes.begin(round.id, d.choose) }; chosen = null; return go("chamber"); }
  if (d.plate) return d.plate === state.party && state.phase === "chamber" ? show() : openPeek(d.plate);
  if (d.goal) { state.goal = d.goal; document.querySelectorAll("[data-goal]").forEach((x) => x.setAttribute("aria-pressed", x === b)); return save(); }
  if (d.vote) {
    state.votes[d.of] = d.vote; save();
    b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); return;
  }
  if (d.starter) {
    const area = $("speech"), text = d.starter.replace(/ ?\.\.\./g, " ").trimEnd() + " ";
    area.value = `${area.value}${area.value && !/\s$/.test(area.value) ? " " : ""}${text}`; state.speech = area.value; countWords(); area.focus(); return save();
  }
  const m = minutes.find(chosen);
  switch (b.id) {
    case "guide-button": return openSheet("guide");
    case "minutes-button": case "minutes-button-2": if (state.log) chosen = state.log; return openSheet("minutes");
    case "results-button": return openSheet("results");
    case "options-button": return openOptions();
    case "unpeek": peek = null; return show();
    case "next": case "call": {
      const problem = missingStep();
      if (problem) { document.querySelector("#panel .hint")?.remove(); b.insertAdjacentHTML("beforebegin", `<p class="hint" role="alert">${problem}</p>`); return; }
      logPhase();
      return go(PHASES[PHASES.indexOf(state.phase) + 1] ?? "done");
    }
    case "fill": for (const p of groups) state.votes[p] ??= round.positions[p].line; return show(true);
    case "deliver": {
      if (!state.speech.trim()) return $("speech").focus();
      logPhase();
      $("caption").hidden = false;
      $("caption").innerHTML = `<p class="who">${chip(state.party)}</p><p class="said">${safe(state.speech)}</p><button class="second" id="end-speech" type="button">${t("endSpeech")}</button>`;
      document.body.classList.add("speaking"); return fly("speaker");
    }
    case "end-speech": $("caption").hidden = true; document.body.classList.remove("speaking"); return fly("speaker");
    case "end-review": show(); return openSheet("minutes");
    case "replay": return both((c) => c.showVotes(historySplit));
    case "back": return go("evaluation");
    case "copy-minutes":
      try { await navigator.clipboard.writeText(minutes.toText(m)); b.textContent = t("copied"); } catch { pop(t("minutes"), `<textarea rows="12" readonly>${safe(minutes.toText(m))}</textarea>`); }
      return;
    case "save-minutes": {
      const link = document.createElement("a"), url = URL.createObjectURL(new Blob([JSON.stringify(m, null, 2)], { type: "application/json" }));
      link.href = url; link.download = minutes.fileName(m); link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); return;
    }
    case "print-minutes": $("print").innerHTML = minutes.toHtml(m, false); return window.print();
    case "delete-minutes": if (sure(b, t("deleteSure"))) { minutes.remove(m.id); chosen = null; openSheet("minutes"); } return;
    case "reset": if (sure(b, t("resetSure"))) { $("pop").close(); peek = null; state = fresh(); show(); } return;
    case "view-button": look.flat = !look.flat; applyView(); saveLook(); return $("pop").close();
    case "quality-button": look.low = !look.low; applyView(); saveLook(); return $("pop").close();
  }
});
document.addEventListener("input", (event) => {
  const el = event.target;
  if (el.id === "speech") { state.speech = el.value; countWords(); }
  if (el.dataset.answer) state.answers[el.dataset.answer] = el.value;
  if (el.id === "pick") state.answers.pick = el.value;
  if (el.dataset.deal) { state.deals[el.dataset.deal] = el.value; log({ type: "deal", party: el.dataset.deal, vote: el.value }); showDeals(); }
  save();
});
document.addEventListener("change", async (event) => {
  if (event.target.id === "choose-minutes") { chosen = event.target.value; openSheet("minutes"); }
  if (event.target.id === "open-minutes") {
    const { first, bad } = await minutes.openFiles([...event.target.files]);
    if (first) chosen = first;
    openSheet("minutes");
    if (bad.length) { const h = $("file-hint"); if (h) { h.hidden = false; h.textContent = t("badFile", { name: bad.join(", ") }); } else pop(t("minutes"), `<p>${safe(t("badFile", { name: bad.join(", ") }))}</p>`); }
  }
});

// A short tap on the chamber opens a party. Dragging turns the camera.
let down = null;
$("stage").addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY, performance.now()]; });
$("stage").addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 9 || performance.now() - down[2] > 500) return;
  const hit = chamber?.partyAt(e.clientX, e.clientY);
  if (hit) openPeek(hit);
});
addEventListener("resize", () => flown && fly(...flown));

// ---- Go ----
try {
  const { createChamber } = await import("./chamber3d.js");
  chamber = await createChamber($("stage"), layout, colours);
  chamber.onFrame = placePlates;
} catch (error) {
  console.warn("No 3D on this device, showing the flat plan.", error);
}
drawFrame();
applyView();
show();
document.body.classList.add("ready");
if (new URLSearchParams(location.search).has("debug")) window.chamber = chamber; // for tests
