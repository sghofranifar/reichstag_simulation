// The game logic of a round. No graphics here, so tools/check-data.mjs can test it in Node.

export const VOTES = ["yes", "no", "abstain"];

// Which votes may a group choose? The party line first, then the open ones.
export const allowedVotes = (round, party) => {
  const p = round.positions[party];
  return [p.line, ...p.open];
};

// Turns the votes of all groups into numbers. seats = { SPD: 153, ... }, votes = { SPD: "yes", ... }
export function countVotes(round, seats, votes) {
  const perParty = {};
  for (const [party, vote] of Object.entries(votes)) perParty[party] = { yes: 0, no: 0, abstain: 0, [vote]: seats[party] };
  for (const [party, split] of Object.entries(round.appVotes)) perParty[party] = { yes: 0, no: 0, abstain: 0, ...split };
  const totals = { yes: 0, no: 0, abstain: 0 };
  for (const p of Object.values(perParty)) for (const v of VOTES) totals[v] += p[v];
  return { perParty, totals, result: totals.yes > totals.no ? "passes" : "fails" };
}

// Applies the rules from data/rules.json for one party and returns the new bars with all reasons.
// agreements = [{ partner: "Z", vote: "abstain" }] means: we agreed that the partner will vote this way.
export function consequences(rules, round, me, votes, result, agreements) {
  const inCabinet = (p) => round.cabinet.includes(p); // parties that support the cabinet
  const outcome = agreements.map((a) => ({
    ...a, state: votes[a.partner] === a.vote ? "kept" : "broken", bothInCabinet: inCabinet(me) && inCabinet(a.partner)
  }));
  const steps = [];
  const add = (rule, extra = "") => steps.push({ rule: rule.id, bar: rule.bar, change: rule.change, reason: rule.reason, party: extra });
  for (const rule of rules.rules) {
    if (rule.rounds && !rule.rounds.includes(round.id)) continue; // a rule for another sitting
    const w = rule.when;
    if (w.result) { if (w.result === result) add(rule); continue; }
    if (w.agreement) {
      const fitting = outcome.filter((o) => o.state === w.agreement && (!w.bothInCabinet || o.bothInCabinet));
      if (fitting.length) add(rule); // counts once, however many agreements there are
      continue;
    }
    // Rules about a vote. Shared bars react to every party, trust and unity only to our own party.
    const shared = rules.bars[rule.bar].scope === "shared";
    for (const party of shared ? w.party : w.party.filter((p) => p === me)) {
      const wanted = w.vote === "line" ? round.positions[party].line : w.vote;
      if (votes[party] === wanted) add(rule, party);
    }
  }
  const bars = {};
  for (const [id, start] of Object.entries(rules.start)) {
    const sum = steps.filter((s) => s.bar === id).reduce((n, s) => n + s.change, 0);
    bars[id] = { before: start, after: Math.max(0, Math.min(100, start + sum)) };
  }
  return { steps, bars, outcome };
}
