/**
 * An SVG path that goes: across from the source → along its own vertical lane → across into the target,
 * with rounded corners. Unlike React Flow's smooth-step path, it always uses `laneX`, even when both
 * ends face the same way (e.g. both on the right side), so every line keeps its own lane.
 */
export function lanePath(sx: number, sy: number, tx: number, ty: number, laneX: number, radius = 14) {
  const dy = ty - sy;
  if (Math.abs(dy) < 1) return { path: `M ${sx},${sy} L ${tx},${ty}`, labelX: (sx + tx) / 2, labelY: sy };

  const r = Math.min(radius, Math.abs(dy) / 2, Math.abs(laneX - sx) || radius, Math.abs(laneX - tx) || radius);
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
