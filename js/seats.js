// Calculates one seat for every deputy. The 3D chamber and the flat plan use the same seats.
// The parties sit from left to right as seen from the president. The exact places inside a block are simplified.

export const ORDER = ["KPD", "SPD", "DDP", "Z", "BVP", "OTH", "WP", "DVP", "DNVP", "NSDAP"];
export const ROOM = { rows: 12, first: 6.4, depth: 0.95, rise: 0.36, gap: 0.028 };
export const rowRadius = (row) => ROOM.first + row * ROOM.depth;

export function layoutSeats(results) {
  const list = ORDER.map((id) => results.find((r) => r.party === id)).filter((r) => r?.seats);
  const total = list.reduce((n, r) => n + r.seats, 0);
  const free = Math.PI - ROOM.gap * (list.length - 1);
  const radiusSum = Array.from({ length: ROOM.rows }, (_, i) => rowRadius(i)).reduce((a, b) => a + b);
  const seats = [], blocks = [];
  let left = Math.PI; // angle: pi is the far left, 0 the far right
  for (const { party, seats: n } of list) {
    const width = free * n / total;
    // Share the seats between the rows: longer rows get more. Largest remainders fill up the rest.
    const exact = Array.from({ length: ROOM.rows }, (_, i) => n * rowRadius(i) / radiusSum);
    const counts = exact.map(Math.floor);
    const rest = n - counts.reduce((a, b) => a + b);
    exact.map((x, i) => [x - counts[i], i]).sort((a, b) => b[0] - a[0] || b[1] - a[1]).slice(0, rest).forEach(([, i]) => counts[i]++);
    const own = [];
    counts.forEach((count, row) => {
      for (let k = 0; k < count; k++) own.push({ party, row, r: rowRadius(row), angle: left - width * (k + 0.5) / count });
    });
    own.sort((a, b) => b.angle - a.angle || a.row - b.row);
    own.forEach((s, i) => { s.index = i; seats.push(s); });
    blocks.push({ party, seats: n, from: left, to: left - width, middle: left - width / 2 });
    left -= width + ROOM.gap;
  }
  return { seats, blocks, total };
}
