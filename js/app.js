// The course of the round: phases, buttons, texts. The pictures are in chamber3d.js and chamber2d.js,
// the game logic is in rules.js, and all historical content is in the files in /data.
import { session, rules, parties, party, election, result, sources, terms, safe, rich, value, footnotes, sourceLink, VOTE_WORDS, VOTE_SIGNS } from "./text.js";
import { layoutSeats } from "./seats.js";
import { allowedVotes, countVotes, consequences, VOTES } from "./rules.js";
import { createPlan } from "./chamber2d.js";
import { select } from "../lib/d3.js";

const $ = (id) => document.getElementById(id);
const round = session.rounds[0];
const groups = parties.filter((p) => p.playedBy === "group").map((p) => p.id);
const seats = Object.fromEntries(election.results.map((r) => [r.party, r.seats]));
const majority = Math.floor(election.totalSeats / 2) + 1;
const layout = layoutSeats(election.results);
const colours = Object.fromEntries(parties.map((p) => [p.id, p.colour]));
const names = Object.fromEntries(parties.map((p) => [p.id, p.short]));

// ---- What this iPad remembers. Stored only on this device, without names. ----
const KEY = "reichstag-1928-round1";
const fresh = () => ({ party: null, phase: "start", goal: null, deals: {}, speech: "", votes: {}, answers: {}, flat: false, low: false });
let state = fresh();
try { state = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { /* storage is switched off: play without saving */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* see above */ } };

const PHASES = [["chamber", "Party"], ["situation", "Situation"], ["talks", "Talks"], ["speech", "Speech"], ["vote", "Vote"], ["effects", "Effects"], ["history", "History"], ["evaluation", "Evaluation"]];
const known = ["start", "done", ...PHASES.map(([id]) => id)];
if (!known.includes(state.phase) || (state.phase !== "start" && !groups.includes(state.party))) state = fresh();

// ---- The two pictures of the chamber ----
const plan = createPlan(document.querySelector("#plan svg"), layout, colours, names, (id) => openPeek(id));
let chamber = null; // stays empty if this device cannot draw 3D
const both = (action) => { action(plan); if (chamber) action(chamber); };

for (const b of layout.blocks) {
  const plate = document.createElement("button");
  plate.className = "plate"; plate.dataset.plate = b.party; plate.style.setProperty("--c", colours[b.party]);
  plate.innerHTML = `<i></i><b>${safe(names[b.party])}</b><span>${b.seats}</span>`;
  $("plates").append(plate);
}
const plates = [...document.querySelectorAll(".plate")];

// Puts the name plates above their blocks and pushes them up where they would overlap.
function placePlates() {
  const placed = [], css = getComputedStyle($("panel")), side = innerWidth >= 900 && !$("panel").hidden;
  const w = side ? innerWidth - parseFloat(css.width) - 24 : innerWidth, bottom = side || $("panel").hidden ? innerHeight : innerHeight * 0.4;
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
  drawCounter(`${sum} seats`, layout.blocks.filter((b) => chosen.includes(b.party)).map((b) => ({ id: b.party, n: b.seats, label: names[b.party], colour: colours[b.party] })),
    election.totalSeats, majority, sum >= majority ? `More than half of all ${election.totalSeats} seats` : `${majority - sum} more for half of the house`);
};
const showTotals = (t, sum) => drawCounter(`${t.yes} yes, ${t.no} no, ${t.abstain} abstentions`,
  VOTES.filter((v) => t[v]).sort((a, b) => "yan".indexOf(a[0]) - "yan".indexOf(b[0])).map((v) => ({ id: v, n: t[v], label: `${VOTE_SIGNS[v]} ${t[v]}`, kind: v })),
  sum, 0, t.yes > t.no ? "The motion passes" : "The motion fails");

// ---- Building blocks for the panel ----
const chip = (id) => `<span class="chip" style="--c:${colours[id]}">${safe(names[id])}</span>`;
const next = (label, id = "next") => `<button class="go" id="${id}" type="button">${label}</button>`;
const facts = (heading, list, notes, kind = "") => `<section class="facts ${kind}"><h3>${heading}</h3><ul>${list.map((f) =>
  `<li>${rich(f.text)}${notes.mark(f.source)}${f.inferred ? ' <em class="ours">our interpretation</em>' : ""}</li>`).join("")}</ul></section>`;

function infoBox(id) {
  const p = party[id], box = session.infoBoxes[id], r = result[id], notes = footnotes();
  const head = `<header class="party-head" style="--c:${p.colour}"><h2>${safe(p.short)}</h2><p>${safe(p.nameEn)}<br><span lang="de">${safe(p.nameDe)}</span></p>
    <dl><div><dt>Seats</dt><dd>${value(r.seats)}${notes.mark(r.source ?? election.source)}</dd></div><div><dt>Vote</dt><dd>${value(r.votePercent, "%")}</dd></div></dl></header>`;
  if (!box) return `${head}<p>The app plays this party. It has no info box.</p>${notes.list()}`;
  return `${head}
    ${facts("Red lines", box.redLines, notes, "red")}${facts("Open to negotiation", box.negotiable, notes, "open")}
    ${facts("Priorities", box.priorities, notes)}${facts("Possible partners", box.partners, notes)}
    ${facts("Programme", box.programme, notes)}${facts("Voters", box.voters, notes)}
    <figure><blockquote lang="de">${rich(box.extract.original)}</blockquote><p>${rich(box.extract.translation)}</p>
    <figcaption>${rich(box.extract.origin)}${notes.mark(box.extract.source)}</figcaption></figure>${notes.list()}`;
}

const voteButtons = (id) => `<div class="votes" role="group" aria-label="Vote of ${safe(names[id])}">${["yes", "abstain", "no"].map((v) => {
  const ok = allowedVotes(round, id).includes(v);
  return `<button type="button" class="${v}" data-vote="${v}" data-of="${id}" aria-pressed="${state.votes[id] === v}" ${ok ? "" : 'disabled title="Against the party line"'}>${VOTE_SIGNS[v]} ${VOTE_WORDS[v]}</button>`;
}).join("")}</div>`;

const outcome = () => countVotes(round, seats, state.votes);
const deals = () => Object.entries(state.deals).filter(([, vote]) => vote).map(([partner, vote]) => ({ partner, vote }));
const effects = () => consequences(rules, round, state.party, state.votes, outcome().result, deals());
const wordCount = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const historySplit = Object.fromEntries(Object.entries(round.history.votes).map(([id, v]) => [id, v]));

// Moves the camera. It waits one moment, until the panel and the counter have their final size.
let flown = null;
function fly(...view) { flown = view; requestAnimationFrame(() => { updateInsets(); chamber?.flyTo(...flown); }); }

// ---- The phases. Each one fills the panel and tells the chamber what to show. ----
const screens = {
  chamber() {
    both((c) => { c.clearVotes(); c.highlight([state.party]); }); fly("party", state.party);
    showSeats([state.party]);
    return `<p class="lead">You speak for this party. Read your box, then tap another party in the chamber to read theirs.</p>${infoBox(state.party)}${next("Hear the situation")}`;
  },
  situation() {
    both((c) => c.highlight()); fly("overview"); $("counter").hidden = true;
    const notes = footnotes();
    return `<h2>${safe(round.title)}</h2><p class="date">${new Date(`${round.date}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
      <ul class="story">${round.situation.map((f) => `<li>${rich(f.text)}${notes.mark(f.source)}</li>`).join("")}</ul>
      <p class="motion"><b>The motion</b>${rich(round.motion)}${notes.mark(round.motionSource)}</p>
      <h3>What is your goal in this round?</h3>
      <div class="choices">${rules.goals.map((g) => `<button type="button" data-goal="${g.id}" aria-pressed="${state.goal === g.id}">${safe(g.text)}</button>`).join("")}</div>
      ${notes.list()}${next("Start the talks")}`;
  },
  talks() {
    fly("overview"); showDeals();
    return `<h2>Talks</h2><p class="lead">Leave your seats and talk to the other groups. The motion needs more yes votes than no votes. Abstentions count for neither side.</p>
      <p class="own">${chip(state.party)} can vote: ${allowedVotes(round, state.party).map((v) => `<b>${VOTE_WORDS[v].toLowerCase()}</b>`).join(" or ")}. <small>${safe(round.positions[state.party].reason)}</small></p>
      <h3>What did the others promise you?</h3>
      <div class="deals">${groups.filter((p) => p !== state.party).map((p) => `<div>${chip(p)}<span class="n">${seats[p]} seats</span>
        <select data-deal="${p}" aria-label="Agreement with ${safe(names[p])}"><option value="">No agreement</option>${allowedVotes(round, p).map((v) =>
          `<option value="${v}" ${state.deals[p] === v ? "selected" : ""}>will vote ${VOTE_WORDS[v].toLowerCase()}</option>`).join("")}</select></div>`).join("")}</div>
      ${next("Go to the speech")}`;
  },
  speech() {
    both((c) => { c.clearVotes(); c.highlight([state.party]); }); fly("speaker"); chamber?.speaker(colours[state.party]); $("counter").hidden = true;
    const note = round.speechNotes[state.party];
    return `<h2>Your speech</h2><p class="lead">Write 60 to 100 words for your party. Say how you will vote and give one reason from your info box.</p>
      ${note ? `<p class="rule">${safe(note)}</p>` : ""}
      <div class="starters">${round.speechStarters.map((s) => `<button type="button" data-starter="${safe(s)}">${safe(s)}</button>`).join("")}</div>
      <label for="speech">Speech</label><textarea id="speech" rows="8">${safe(state.speech)}</textarea><p id="words" class="small"></p>
      <button class="second" id="deliver" type="button">Show it in the chamber</button>${next("Go to the vote")}`;
  },
  vote() {
    both((c) => { c.clearVotes(); c.highlight(); }); fly("vote"); $("counter").hidden = true;
    return `<h2>The vote</h2><p class="motion">${rich(round.motion)}</p><h3>Your vote</h3>
      <div class="ballot">${chip(state.party)}${voteButtons(state.party)}</div>
      <h3>Ask the other groups and enter their votes</h3>
      ${groups.filter((p) => p !== state.party).map((p) => `<div class="ballot">${chip(p)}${voteButtons(p)}</div>`).join("")}
      <button class="second" id="fill" type="button">Fill open entries with the party line</button>
      <p class="small">A greyed button would break the party line. The app votes for WP, NSDAP and the small parties.</p>${next("Call the vote", "call")}`;
  },
  effects() {
    const o = outcome(), e = effects(), goal = rules.goals.find((g) => g.id === state.goal), bar = e.bars[goal?.bar];
    both((c) => { c.highlight(); c.showVotes(o.perParty); }); fly("vote"); showTotals(o.totals, election.totalSeats);
    const way = bar ? Math.sign(bar.after - bar.before) * goal.direction : 0;
    return `<h2>${o.result === "passes" ? "The motion passes" : "The motion fails"}</h2><p class="lead">${o.totals.yes} yes, ${o.totals.no} no, ${o.totals.abstain} abstentions.</p>
      ${goal ? `<p class="own">Your goal: <b>${safe(goal.text)}</b>. The bar moved ${way > 0 ? "towards" : way < 0 ? "away from" : "neither towards nor away from"} it.</p>` : ""}
      ${Object.entries(rules.bars).map(([id, b]) => {
        const v = e.bars[id], own = e.steps.filter((s) => s.bar === id), d = v.after - v.before;
        return `<section class="bar"><h3>${safe(b.name)}${b.scope === "party" ? ` <small>${safe(names[state.party])}</small>` : ""}<span>${v.before} → <b>${v.after}</b></span></h3>
          <div class="meter ${d < 0 ? "down" : "up"}" style="--from:${v.before}%;--to:${v.after}%"><i></i></div><p class="ends"><span>${safe(b.low)}</span><span>${safe(b.high)}</span></p>
          <ul>${own.length ? own.map((s) => `<li><b>${s.change > 0 ? "+" : "−"}${Math.abs(s.change)}</b><span>${safe(s.reason)}${s.party && s.party !== state.party ? ` <small>(${safe(names[s.party])})</small>` : ""}</span></li>`).join("") : "<li><b>0</b><span>No rule applies here.</span></li>"}</ul></section>`;
      }).join("")}
      <p class="rule">${safe(rules.label)}. You can question every rule in the evaluation.</p>${next("Compare with history")}`;
  },
  history() {
    both((c) => { c.highlight(); c.showVotes(historySplit); }); fly("vote");
    const h = round.history, sum = h.totals.yes + h.totals.no + h.totals.abstain, notes = footnotes(), mine = outcome();
    showTotals(h.totals, sum);
    const word = (v) => VOTES.filter((x) => v[x]).map((x) => `${v[x]} ${VOTE_SIGNS[x]}`).join(", ");
    return `<h2>What really happened</h2><p class="lead">The chamber now shows the real vote of 16 November 1928. Deputies without a card did not take part.</p>
      <ul class="story">${h.facts.map((f) => `<li>${rich(f.text)}${notes.mark(f.source)}</li>`).join("")}</ul>
      <table><thead><tr><th scope="col">Party</th><th scope="col">Your vote</th><th scope="col">1928${notes.mark(h.source)}</th></tr></thead><tbody>${layout.blocks.map((b) =>
        `<tr><th scope="row">${chip(b.party)}</th><td>${word(mine.perParty[b.party])}</td><td>${word(h.votes[b.party])}</td></tr>`).join("")}
        <tr class="sum"><th scope="row">Result</th><td>${mine.result}</td><td>fails</td></tr></tbody></table>
      <p class="small">✓ yes, ✕ no, – abstain</p>
      <button class="second" id="replay" type="button">Play the real vote again</button>
      <details class="sources"><summary>What came next, up to March 1930</summary><ol class="events">${session.events.filter((x) => x.date > round.date).map((x) => `<li><b>${safe(x.date)}</b> ${rich(x.text)}${notes.mark(x.source)}</li>`).join("")}</ol></details>
      ${notes.list()}${next("Go to the evaluation")}`;
  },
  evaluation() {
    both((c) => { c.clearVotes(); c.highlight(); }); fly("intro"); $("counter").hidden = true;
    const used = [...new Set(effects().steps.map((s) => s.rule))].map((id) => rules.rules.find((r) => r.id === id));
    return `<h2>Why is parliament not a game?</h2><p class="lead">Answer in full sentences. Your answers stay on this iPad.</p>
      ${rules.evaluation.map((q, i) => `<div class="question"><label for="q-${q.id}">${i + 1}. ${safe(q.question)}</label>
        ${q.prompts.length ? `<p class="small">Think about: ${q.prompts.map(safe).join(", ")}</p>` : ""}
        ${q.pickRule ? `<select id="pick" aria-label="Consequence rule"><option value="">Choose a rule from your round</option>${used.map((r) => `<option value="${r.id}" ${state.answers.pick === r.id ? "selected" : ""}>${safe(rules.bars[r.bar].name)} ${r.change > 0 ? "+" : "−"}${Math.abs(r.change)}: ${safe(r.reason)}</option>`).join("")}</select>` : ""}
        <textarea id="q-${q.id}" data-answer="${q.id}" rows="4">${safe(state.answers[q.id] ?? "")}</textarea></div>`).join("")}
      <button class="second" id="copy" type="button">Copy our speech and answers</button>${next("Finish round 1")}`;
  },
  done() {
    both((c) => { c.clearVotes(); c.highlight(); }); fly("overview"); showSeats([]); $("counter").hidden = true;
    return `<h2>Round 1 is finished</h2><p class="lead">More rounds for session 1 are still to be built.</p>
      <button class="second" id="copy" type="button">Copy our speech and answers</button>
      <button class="second" id="back" type="button">Back to the evaluation</button>${next("Start again with a new group", "reset")}
      <p class="small">Starting again deletes the speech and the answers on this iPad.</p>`;
  }
};

// The agreements light up in the chamber while the groups talk
function showDeals() {
  const own = [state.party, ...deals().map((d) => d.partner)];
  both((c) => { c.clearVotes(); c.highlight(own); }); showSeats(own);
}

// What still has to be done before the next phase? An empty text means: nothing.
function missingStep() {
  if (state.phase === "situation" && !state.goal) return "Choose a goal first.";
  if (state.phase === "speech" && wordCount(state.speech) < 20) return "Write at least 20 words first.";
  if (state.phase === "vote" && groups.some((p) => !state.votes[p])) return "Some votes are still open.";
  if (state.phase === "evaluation" && (!state.answers.pick || rules.evaluation.some((q) => wordCount(state.answers[q.id] ?? "") < 5))) return "Answer all four questions and choose a rule first.";
  return "";
}

// ---- Showing a phase ----
let peek = null; // another party's info box, opened by tapping on the chamber
function show(keepScroll) {
  const start = state.phase === "start", panel = $("panel"), top = panel.scrollTop;
  document.body.dataset.phase = state.phase;
  $("start").hidden = !start; panel.hidden = start; $("caption").hidden = true;
  if (state.phase !== "speech") chamber?.speaker(null);
  if (start) {
    $("counter").hidden = true; both((c) => { c.clearVotes(); c.highlight(); }); fly("intro");
  } else {
    panel.innerHTML = screens[state.phase]();
    panel.scrollTop = keepScroll ? top : 0;
    panel.classList.remove("enter"); void panel.offsetWidth; panel.classList.add("enter");
    if (state.phase === "speech") countWords();
  }
  const now = PHASES.findIndex(([id]) => id === state.phase);
  $("steps").innerHTML = PHASES.map(([, name], i) => `<li ${i === now ? 'aria-current="step"' : ""} class="${state.phase === "done" || i < now ? "past" : ""}"><span>${name}</span></li>`).join("");
  save();
}
function go(phase) { peek = null; state.phase = phase; show(); }

function openPeek(id) {
  if (state.phase === "start") return;
  peek = id;
  both((c) => c.highlight([id])); fly("party", id);
  $("panel").innerHTML = `<button class="second" id="unpeek" type="button">Back to ${PHASES.find(([p]) => p === state.phase)?.[1].toLowerCase() ?? "the round"}</button>${infoBox(id)}`;
  $("panel").scrollTop = 0;
}

// Tells the chamber which parts of the window are covered, so that the panel never hides it
function updateInsets() {
  const box = (id) => $(id).getBoundingClientRect(), top = box("top").bottom;
  if (state.phase === "start") return chamber?.setInsets({ left: 0, right: 0, top: document.querySelector(".title").getBoundingClientRect().bottom, bottom: innerHeight - document.querySelector(".cards").getBoundingClientRect().top });
  if (!$("caption").hidden) return chamber?.setInsets({ left: 0, right: 0, top, bottom: innerHeight - box("caption").top });
  const upright = innerWidth < 900, cover = upright ? innerHeight - box("panel").top : 0;
  const counter = $("counter").hidden ? 0 : box("counter").height + 14;
  chamber?.setInsets({ left: 0, right: upright ? 0 : innerWidth - box("panel").left, top, bottom: cover + counter });
}

function countWords() { const n = wordCount(state.speech); $("words").textContent = `${n} ${n === 1 ? "word" : "words"}`; }

let popped = 0;
function pop(title, html, lang = "en") {
  $("pop").innerHTML = `<h2 id="pop-title" lang="${lang}">${safe(title)}</h2>${html}<button class="second" data-close type="button">Close</button>`;
  if (!$("pop").open) $("pop").showModal();
}

function applyView() {
  const flat = state.flat || !chamber;
  $("plan").hidden = !flat; $("stage").hidden = flat; $("plates").hidden = flat; document.body.classList.toggle("flat", flat);
  chamber?.run(!flat); chamber?.setQuality(state.low ? "low" : "high");
  $("view-button").textContent = flat ? "3D view" : "Flat view"; $("view-button").hidden = !chamber;
  $("quality-button").textContent = state.low ? "Quality: low" : "Quality: high"; $("quality-button").hidden = flat;
}

// ---- Start screen ----
$("start").innerHTML = `<div class="title"><h1 id="start-title">Weimar Reichstag</h1><p>${election.totalSeats} seats and no party with a majority. Choose your party and take your seats.</p></div>
  <div class="cards">${groups.map((id, i) => `<button type="button" data-choose="${id}" style="--c:${colours[id]};--i:${i}"><b>${safe(names[id])}</b><span>${safe(party[id].nameEn)}</span><strong>${seats[id]}<small> seats</small></strong></button>`).join("")}</div>`;

// ---- One listener for all taps ----
document.addEventListener("click", async (event) => {
  const b = event.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.term) return pop(d.term, `<p>${rich(terms[d.term]?.text ?? "[Fact missing]")}</p>${terms[d.term] ? `<p class="small">Source: ${sourceLink(terms[d.term].source)}</p>` : ""}`, "de");
  if (d.source) return pop("Source", `<p>${sourceLink(d.source)}</p>`);
  if ("close" in d) return $("pop").close();
  if (d.choose) { state = { ...fresh(), party: d.choose, flat: state.flat, low: state.low }; return go("chamber"); }
  if (d.plate) return d.plate === state.party && state.phase === "chamber" ? show() : openPeek(d.plate);
  if (d.goal) { state.goal = d.goal; document.querySelectorAll("[data-goal]").forEach((x) => x.setAttribute("aria-pressed", x === b)); return save(); }
  if (d.vote) {
    state.votes[d.of] = d.vote; save();
    b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); return;
  }
  if (d.starter) {
    const t = $("speech"), text = d.starter.replace(/ ?\.\.\./g, " ").trimEnd() + " ";
    t.value = `${t.value}${t.value && !/\s$/.test(t.value) ? " " : ""}${text}`; state.speech = t.value; countWords(); t.focus(); return save();
  }
  switch (b.id) {
    case "unpeek": peek = null; return show();
    case "next": case "call": {
      const problem = missingStep();
      if (problem) { document.querySelector(".hint")?.remove(); b.insertAdjacentHTML("beforebegin", `<p class="hint" role="alert">${problem}</p>`); return; }
      const i = PHASES.findIndex(([id]) => id === state.phase);
      return go(PHASES[i + 1]?.[0] ?? "done");
    }
    case "fill": for (const p of groups) state.votes[p] ??= round.positions[p].line; return show(true);
    case "deliver": {
      if (!state.speech.trim()) return $("speech").focus();
      $("caption").hidden = false; $("caption").style.setProperty("--c", colours[state.party]);
      $("caption").innerHTML = `<p class="who">${chip(state.party)}</p><p class="said">${safe(state.speech)}</p><button class="second" id="end-speech" type="button">Back to the text</button>`;
      document.body.classList.add("speaking"); fly("speaker"); return;
    }
    case "end-speech": $("caption").hidden = true; document.body.classList.remove("speaking"); return fly("speaker");
    case "replay": return both((c) => c.showVotes(historySplit));
    case "back": return go("evaluation");
    case "copy": {
      const rule = rules.rules.find((r) => r.id === state.answers.pick);
      const text = [`${names[state.party]}, ${round.title}`, "", "Speech", state.speech, ...rules.evaluation.flatMap((q) => ["", q.question, ...(q.pickRule && rule ? [`Rule: ${rule.reason}`] : []), state.answers[q.id] ?? ""])].join("\n");
      try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { pop("Speech and answers", `<textarea rows="12" readonly>${safe(text)}</textarea>`); }
      return;
    }
    case "reset": if (Date.now() - popped > 4000) { popped = Date.now(); b.textContent = "Tap again to delete everything"; return; } state = { ...fresh(), flat: state.flat, low: state.low }; return show();
    case "view-button": state.flat = !state.flat; applyView(); return save();
    case "quality-button": state.low = !state.low; applyView(); return save();
  }
});
document.addEventListener("input", (event) => {
  const t = event.target;
  if (t.id === "speech") { state.speech = t.value; countWords(); }
  if (t.dataset.answer) state.answers[t.dataset.answer] = t.value;
  if (t.id === "pick") state.answers.pick = t.value;
  if (t.dataset.deal) { state.deals[t.dataset.deal] = t.value; showDeals(); }
  save();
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
applyView();
show();
document.body.classList.add("ready");
if (new URLSearchParams(location.search).has("debug")) window.chamber = chamber; // for tests
