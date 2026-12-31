import { test, expect } from "vitest";
import { clock, start, step, navigate } from "./game";
function run(fps: number) {
  const g = start(),
    frame = clock();
  let i = 0;
  for (let f = 0; f < fps * 25; f++)
    frame(1 / fps, () => {
      if (i === 0) g.queue.push(["a", "ArrowUp"]);
      if (i === 90) g.queue.push(["b", "ArrowRight"]);
      if (i === 152) g.queue.push(["b"]);
      step(g);
      i++;
    });
  return g;
}
test("描画頻度に依存しない", () => {
  expect(run(30)).toEqual(run(60));
  expect(run(120)).toEqual(run(60));
});
test("夜明けは後退しない", () => {
  const g = start();
  g.x = 800;
  navigate(g);
  g.x = 600;
  navigate(g);
  expect([g.distance, g.dawn]).toEqual([400, 0.8]);
});

test("縮帆すると速力と風による傾きが減る", () => {
  const full = start();
  const reefed = start();
  reefed.area = 0.5;
  step(full);
  step(reefed);
  expect(reefed.speed).toBeLessThan(full.speed);
  expect(reefed.heel).toBeCloseTo(full.heel / 2);
});

test("収納後も横波で傾き、展開してもシート設定を保つ", () => {
  const g = start();
  g.pos = 1;
  g.sheet = 45;
  g.queue.push(["s", "KeyS"]);
  for (let i = 0; i < 125; i++) step(g);
  expect(g.area).toBe(0);
  g.time = 20;
  step(g);
  expect(Math.abs(g.heel)).toBeGreaterThan(0.5);
  g.queue.push(["w", "KeyW"]);
  for (let i = 0; i < 60; i++) step(g);
  expect(g.area).toBeCloseTo(0.5);
  expect(g.sheet).toBe(45);
});
