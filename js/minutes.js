// The minutes ("Protokoll"): what a group did, step by step, with the time.
// Only ids and numbers are stored, so old minutes can be read in both languages.
import { round, rounds, session, rules, party, t, tr, lang, safe, shortName, longDate, VOTE_SIGNS } from "./text.js";

const KEY = "reichstag-minutes", KEEP = 40; // the oldest minutes go when there are more than 40
const read = () => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(x) ? x.filter(isMinutes) : []; } catch { return []; } };
let store = read();
let opened = []; // minutes from files, only until the page is closed
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage is off or full: minutes last until the page is closed */ } };

export const all = () => [...opened, ...store];
export const find = (id) => all().find((m) => m.id === id);
export const isOpened = (id) => opened.some((m) => m.id === id);

export function begin(roundId, partyId) {
  const m = { kind: "reichstag-minutes", version: 1, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, started: new Date().toISOString(), session: session.id, round: roundId, party: partyId, finished: false, entries: [] };
  store = [m, ...store].slice(0, KEEP);
  add(m.id, { type: "party", party: partyId });
  return m.id;
}
export function add(id, entry) {
  const m = store.find((x) => x.id === id);
  if (!m) return;
  m.entries.push({ at: new Date().toISOString(), ...entry });
  write();
}
// The last entry of one kind, for example to see whether a speech has changed
export const last = (id, type, test = () => true) => store.find((x) => x.id === id)?.entries.findLast((e) => e.type === type && test(e));
export function finish(id) { const m = store.find((x) => x.id === id); if (m) { m.finished = true; write(); } }
export function remove(id) { store = store.filter((m) => m.id !== id); opened = opened.filter((m) => m.id !== id); write(); }

// Files can come from anywhere, so check them before showing them
function isMinutes(m) {
  return m?.kind === "reichstag-minutes" && typeof m.id === "string" && !isNaN(Date.parse(m.started)) && !!party[m.party] &&
    rounds.some((r) => r.id === m.round) && Array.isArray(m.entries) && m.entries.every((e) => typeof e?.type === "string" && !isNaN(Date.parse(e.at)));
}
export async function openFiles(files) {
  const bad = [];
  let first = null;
  for (const file of files) {
    try {
      const m = JSON.parse(await file.text());
      if (!isMinutes(m)) throw new Error("no minutes");
      if (!find(m.id)) opened.push(m);
      first ??= m.id;
    } catch { bad.push(file.name); }
  }
  return { first, bad };
}
export const fileName = (m) => `${lang === "de" ? "Protokoll" : "Minutes"}_${party[m.party].short}_${m.started.slice(0, 10)}_${m.id.slice(-4)}.json`;

// ---- Turning entries into text ----
const time = (iso) => new Date(iso).toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
const WILL = { yes: "willYes", no: "willNo", abstain: "willAbstain" };
const sign = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;
const num = (n) => Number(n) || 0;
export const roundOf = (m) => rounds.find((r) => r.id === m.round);
const nameIn = (m, id) => shortName(id, roundOf(m));
export const canShow = (m) => m.round === round.id; // the chamber has the seats of one sitting only
export const label = (m) => `${nameIn(m, m.party)}, ${tr(roundOf(m), "short")}, ${longDate(m.started)}, ${time(m.started)}${isOpened(m.id) ? ` (${t("fromFile")})` : m.finished ? "" : ` (${t("running")})`}`;
const totals = (e) => t("totals", { yes: num(e.totals?.yes), no: num(e.totals?.no), abstain: num(e.totals?.abstain) });

// Every entry becomes { head, lines, show }. head and lines are plain text, "show" says whether the chamber can replay it.
export function describe(m, e) {
  const goal = rules.goals.find((g) => g.id === e.goal), rule = (id) => rules.rules.find((r) => r.id === id), date = longDate(roundOf(m).date);
  switch (e.type) {
    case "party": return { head: t("logParty", { party: nameIn(m, e.party) }) };
    case "read": return { head: t("logRead", { party: nameIn(m, e.party) }) };
    case "goal": return { head: t("logGoal", { goal: goal ? tr(goal) : e.goal }) };
    case "deal": return { head: WILL[e.vote] ? t("logDeal", { party: nameIn(m, e.party), vote: t(WILL[e.vote]) }) : t("logNoDeal", { party: nameIn(m, e.party) }) };
    case "speech": return { head: t("logSpeech", { party: nameIn(m, m.party) }), lines: [String(e.text)], quote: true, show: true };
    case "vote": return {
      head: `${t("logVote", { result: t(e.result === "passes" ? "passesShort" : "failsShort") })} ${totals(e)}.`, show: true,
      lines: [Object.entries(e.perParty ?? {}).map(([id, v]) => `${nameIn(m, id)} ${["yes", "no", "abstain"].filter((x) => num(v[x])).map((x) => `${num(v[x])} ${VOTE_SIGNS[x]}`).join(" ")}`).join(", "),
        ...(e.agreements ?? []).map((a) => t(a.state === "kept" ? "logKept" : "logBroken", { party: nameIn(m, a.partner) }))]
    };
    case "effects": return {
      head: t("logEffects"),
      lines: Object.entries(rules.bars).filter(([id]) => e.bars?.[id]).map(([id, b]) => {
        const why = (e.steps ?? []).filter((s) => s.bar === id).map((s) => `${sign(num(s.change))} ${rule(s.rule) ? tr(rule(s.rule), "reason") : s.rule}`);
        return `${tr(b, "name")}: ${num(e.bars[id].before)} → ${num(e.bars[id].after)}${why.length ? `. ${why.join(" ")}` : ""}`;
      })
    };
    case "history": return { head: t("logHistory", { date }), show: true };
    case "answers": return {
      head: t("logAnswers"),
      pairs: rules.evaluation.map((q) => [tr(q, "question") + (q.pickRule && rule(e.pick) ? ` ${t("rule")}: ${tr(rule(e.pick), "reason")}` : ""), String(e.answers?.[q.id] ?? "")])
    };
    default: return { head: e.type };
  }
}

const heading = (m) => { const r = roundOf(m); return t("minutesTitle", { n: r.number, round: tr(r, "title") }); };
export function toHtml(m, buttons) {
  return `<article class="minutes" style="--c:${party[m.party].colour}"><h2>${safe(heading(m))}</h2><p class="who"><b>${safe(nameIn(m, m.party))}</b> ${longDate(m.started)}</p>
    <ol>${m.entries.map((e, i) => {
      const d = describe(m, e);
      return `<li class="${d.lines || d.pairs ? "big" : ""}"><time>${time(e.at)}</time><div><p class="head">${safe(d.head)}</p>
        ${d.quote ? `<blockquote>${safe(d.lines[0])}</blockquote>` : (d.lines ?? []).filter(Boolean).map((l) => `<p>${safe(l)}</p>`).join("")}
        ${(d.pairs ?? []).map(([q, a]) => `<p class="q">${safe(q)}</p><p class="a">${safe(a)}</p>`).join("")}
        ${buttons && d.show && canShow(m) ? `<button type="button" class="see" data-see="${i}">${t("showInChamber")}</button>` : ""}</div></li>`;
    }).join("")}</ol></article>`;
}
export const toText = (m) => [heading(m), `${nameIn(m, m.party)}, ${longDate(m.started)}`, "", ...m.entries.flatMap((e) => {
  const d = describe(m, e);
  return [`${time(e.at)}  ${d.head}`, ...(d.lines ?? []).filter(Boolean).map((l) => `       ${l}`), ...(d.pairs ?? []).flatMap(([q, a]) => [`       ${q}`, `       ${a}`])];
})].join("\n");
