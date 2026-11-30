type Direction = [number, number, number];
const normalize = (v: Direction): Direction => {
  const length = Math.hypot(...v) || 1;
  return v.map(value => value / length) as Direction;
};
const cross = (a: Direction, b: Direction): Direction => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];

/** Symmetric source samples; pixel noise belongs to the shadow filter, not the light. */
export const shadowLightDirections = (direction: Direction, count: number, radiusDegrees: number): Direction[] => {
  const center = normalize(direction);
  const samples = Math.max(1, Math.min(25, Math.floor(count)));
  if (samples === 1 || radiusDegrees <= 0) return [center];
  const tangent = normalize(cross(center, Math.abs(center[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
  const bitangent = cross(center, tangent);
  const radius = Math.tan(Math.min(45, radiusDegrees) * Math.PI / 180);
  const pairs = Math.floor(samples / 2);
  const result: Direction[] = samples % 2 ? [center] : [];
  for (let i = 0; i < pairs; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const distance = radius * Math.sqrt((i + 0.5) / pairs);
    const offset = tangent.map((value, axis) => distance * (value * Math.cos(angle) + bitangent[axis] * Math.sin(angle)));
    result.push(normalize(center.map((value, axis) => value + offset[axis]) as Direction));
    result.push(normalize(center.map((value, axis) => value - offset[axis]) as Direction));
  }
  return result;
};
