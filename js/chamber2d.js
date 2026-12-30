// The flat seating plan, drawn with D3. It offers the same functions as the 3D chamber, for slow devices.
import { select } from "../lib/d3.js";
import { VOTE_SIGNS } from "./text.js";

export function createPlan(svgNode, layout, colours, names, onTap) {
  const svg = select(svgNode).attr("viewBox", "-21.5 -20.4 43 22.4");
  const X = (s) => s.r * Math.cos(s.angle), Y = (s) => -s.r * Math.sin(s.angle);
  const seat = svg.append("g").selectAll("g").data(layout.seats).join("g")
    .attr("transform", (s) => `translate(${X(s)},${Y(s)})`).attr("class", "seat");
  seat.append("circle").attr("r", 0.34).attr("fill", (s) => colours[s.party]);
  seat.append("text").attr("dy", "0.2").attr("text-anchor", "middle");
  // Small parties sit close together, so a name moves up where it would cover the one before it
  let end = -99, lift = 0;
  const lifts = new Map(layout.blocks.map((b) => {
    const x = 17.5 * Math.cos(b.middle), half = names(b.party).length * 0.27, top = Math.abs(Math.cos(b.middle)) <= 0.35;
    lift = top && x - half < end + 0.3 && !lift ? 1.1 : 0;
    end = Math.max(end, top ? x + half : -99);
    return [b, lift];
  }));
  const plate = svg.append("g").selectAll("text").data(layout.blocks).join("text")
    .attr("class", "plan-name").attr("text-anchor", (b) => (Math.cos(b.middle) > 0.35 ? "start" : Math.cos(b.middle) < -0.35 ? "end" : "middle"))
    .attr("x", (b) => 17.5 * Math.cos(b.middle)).attr("y", (b) => -17.5 * Math.sin(b.middle) - (Math.abs(Math.cos(b.middle)) > 0.35 ? 0 : 0.3) - lifts.get(b))
    .text((b) => names(b.party));
  svg.on("click", (event) => {
    const d = select(event.target).datum(); // the seat or the name that was tapped
    if (d?.party) onTap(d.party);
  });
  return {
    rename() { plate.text((b) => names(b.party)); }, // after a change of language
    highlight(parties) {
      const on = (p) => !parties?.length || parties.includes(p);
      seat.attr("opacity", (s) => (on(s.party) ? 1 : 0.25)); plate.attr("opacity", (b) => (on(b.party) ? 1 : 0.45));
    },
    showVotes(split) {
      const used = {};
      seat.attr("opacity", 1).select("text").text((s) => {
        const v = split[s.party] ?? {}, k = used[s.party] = (used[s.party] ?? -1) + 1;
        const vote = k < v.yes ? "yes" : k < v.yes + v.no ? "no" : k < v.yes + v.no + v.abstain ? "abstain" : null;
        return vote ? VOTE_SIGNS[vote] : "";
      });
    },
    clearVotes() { seat.select("text").text(""); }
  };
}
