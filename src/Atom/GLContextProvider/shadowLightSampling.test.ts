import { shadowLightDirections } from "./shadowLightSampling";

it.each([[0, 0, 1], [1, 2, 3]])("keeps the light source centered as softness increases (%j)", (x, y, z) => {
  const direction: [number, number, number] = [x, y, z];
  const length = Math.hypot(...direction);
  const center = direction.map(value => value / length);
  for (const softness of [1.5, 4, 8]) {
    const views = shadowLightDirections(direction, 9, softness);
    expect(views).toHaveLength(9);
    const sum = [0, 0, 0];
    for (const view of views) {
      expect(Math.hypot(...view)).toBeCloseTo(1, 10);
      expect(view.reduce((dot, v, i) => dot + v * center[i], 0)).toBeGreaterThanOrEqual(Math.cos(softness * Math.PI / 180));
      view.forEach((value, i) => { sum[i] += value; });
    }
    const sumLength = Math.hypot(...sum);
    sum.forEach((value, i) => expect(value / sumLength).toBeCloseTo(center[i], 10));
  }
});

it("uses the central light for zero softness or a single view", () => {
  expect(shadowLightDirections([0, 0, 2], 9, 0)).toEqual([[0, 0, 1]]);
  expect(shadowLightDirections([0, 0, 2], 1, 8)).toEqual([[0, 0, 1]]);
});
