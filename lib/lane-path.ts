/**
 * An SVG path that goes: across from the source → along its own vertical lane → across into the target,
 * with rounded corners. Unlike React Flow's smooth-step path, it always uses `laneX`, even when both
 * ends face the same way (e.g. both on the right side), so every line keeps its own lane.
 */
export function lanePath(sx: number, sy: number, tx: number, ty: number, laneX: number, radius = 14) {
  const dy = ty - sy;
  if (Math.abs(dy) < 1) return { path: `M ${sx},${sy} L ${tx},${ty}`, labelX: (sx + tx) / 2, labelY: sy };

  const r = Math.min(
    radius,
    Math.abs(dy) / 2,
    Math.abs(laneX - sx) || radius,
    Math.abs(laneX - tx) || radius,
  );
  const vy = Math.sign(dy); // down = 1, up = -1
  const inX = Math.sign(laneX - sx) || 1; // direction from source to lane
  const outX = Math.sign(tx - laneX) || -1; // direction from lane to target

  const path = [
    `M ${sx},${sy}`,
    `L ${laneX - inX * r},${sy}`,
    `Q ${laneX},${sy} ${laneX},${sy + vy * r}`,
    `L ${laneX},${ty - vy * r}`,
    `Q ${laneX},${ty} ${laneX + outX * r},${ty}`,
    `L ${tx},${ty}`,
  ].join(" ");
  return { path, labelX: laneX, labelY: (sy + ty) / 2 };
}

type Point = { x: number; y: number };

/**
 * An SVG path through fixed turning points (straight segments, rounded corners), for lines that
 * need more than one turn to stay clear of other boxes. The label sits in the middle of the
 * longest segment.
 */
export function viaPath(points: Point[], radius = 14) {
  const parts = [`M ${points[0].x},${points[0].y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const [p, c, n] = [points[i - 1], points[i], points[i + 1]];
    const lenIn = Math.hypot(c.x - p.x, c.y - p.y);
    const lenOut = Math.hypot(n.x - c.x, n.y - c.y);
    const r = Math.min(radius, lenIn / 2, lenOut / 2);
    const a = { x: c.x - ((c.x - p.x) / (lenIn || 1)) * r, y: c.y - ((c.y - p.y) / (lenIn || 1)) * r };
    const b = { x: c.x + ((n.x - c.x) / (lenOut || 1)) * r, y: c.y + ((n.y - c.y) / (lenOut || 1)) * r };
    parts.push(`L ${a.x},${a.y}`, `Q ${c.x},${c.y} ${b.x},${b.y}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x},${last.y}`);

  let best = 0;
  let label = points[0];
  for (let i = 1; i < points.length; i++) {
    const [p, c] = [points[i - 1], points[i]];
    const len = Math.hypot(c.x - p.x, c.y - p.y);
    if (len > best) {
      best = len;
      label = { x: (p.x + c.x) / 2, y: (p.y + c.y) / 2 };
    }
  }
  return { path: parts.join(" "), labelX: label.x, labelY: label.y };
}
