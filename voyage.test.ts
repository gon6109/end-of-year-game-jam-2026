import { expect, test } from "vitest";
import { navigate, start, step, type Key } from "./game";
import { endingScene, preview } from "./ending";
import { duration, score, Track } from "./score";
import { surface } from "./sea";
import { swell, chop } from "./spectrum";

test("最接近までの距離を一度だけ加点し、未到着ならボーナスなし", () => {
  const game = start();
  for (const x of [100, 675.5, 400, 675]) {
    game.x = x;
    navigate(game);
  }
  game.result = "転覆";
  expect(score(game)).toEqual({meters:675, progress:3375, arrival:0, speed:0, total:3375});
});

test("理論上の最短で満点、所要時間に応じてボーナスが下がる", () => {
  const game = start();
  game.x = 1000;
  navigate(game);
  game.time = 125;
  expect(score(game).total).toBe(10000);
  game.time = 250;
  expect(score(game).total).toBe(8500);
  expect(duration(250)).toBe("04:10.0");
});

test.each([["arrival","入江に到着"],["overboard","落水"],["capsize","転覆"]])(
  "%s の演出中は時間とスコアが変わらない", (kind, result) => {
    const g = preview(kind);
    step(g);
    expect(g.result).toBe(result);
    const time = g.time, points = score(g);
    for (let i=0;i<480;i++) step(g);
    const scene = endingScene(g);
    expect(scene.speed).toBe(0);
    expect(g.time).toBe(time);
    expect(score(g)).toEqual(points);
    if (result==="入江に到着") expect(scene.area).toBe(0);
  });

test("東向きの船に対して横波の山が南北から近づく", () => {
  const g = start();
  for (const [time, z] of [[19,6],[98,-6]]) {
    g.time = time;
    const sea = surface(g);
    const added = (x:number,z:number) => sea.height(x,z)
      -swell.sample(x,z)*(1+3.6*sea.intensity)-chop.sample(x,z)*(1+.65*sea.intensity);
    expect(added(0,z)).toBeCloseTo(sea.amplitude);
    expect(added(z,0)).toBeCloseTo(0);
  }
});

test("通常出航から三つの嵐を越え、灯台へ着いて航跡を記録する", () => {
  const g = start(), track = new Track();
  const commands: [number, Key?][] = [
    [0,"ArrowRight"], [20,"ArrowUp"], [122], [180,"ArrowLeft"], [240],
    [21*60,"ArrowLeft"],[21*60+27],
    [55*60,"ArrowLeft"],[55*60+33],
    [67*60,"ArrowLeft"],[67*60+30],
    [88*60,"ArrowLeft"],[88*60+33],
    [100*60,"ArrowRight"],[100*60+33],
    [110*60,"ArrowRight"],[110*60+33],
  ];
  for(let i=0; !g.result && i<60*210; i++) {
    if (commands[0]?.[0] === i) {
      g.queue.push(["test"]);
      const key = commands.shift()![1];
      if (key) g.queue.push(["test",key]);
    }
    step(g);
    track.record(g);
  }
  expect(g.result).toBe("入江に到着");
  expect(g.time).toBeGreaterThan(112);
  expect(track.points.at(-1)).toEqual([g.x,g.y]);
  expect(track.chart().route).not.toMatch(/NaN|Infinity/);
});

test("移動中の再指示は現在位置から。古い入力を離しても舵は効く", () => {
  const g = start();
  g.queue.push(["指1", "ArrowUp"]);
  for (let i=0;i<25;i++) step(g);
  const turnAt = g.pos;
  expect(turnAt).toBeGreaterThan(0);
  g.queue.push(["指2", "ArrowLeft"],["指1"]);
  step(g);
  expect(g.pos).toBeLessThan(turnAt);
  expect(g.pos).toBeGreaterThan(0);
  for (let i=0;i<40;i++) step(g);
  expect(g.rudder).toBe(-1);
  expect(g.sheet).toBe(90);
});

test("シート操作を中断して舵を離しても、シート操作は再開しない", () => {
  const g = start();
  g.queue.push(["↑", "ArrowUp"]);
  for(let i=0;i<92;i++) step(g);
  const sheet = g.sheet;
  expect(sheet).toBeLessThan(90);
  expect(sheet).toBeGreaterThan(0);
  g.queue.push(["→", "ArrowRight"]);
  for(let i=0;i<82;i++) step(g);
  g.queue.push(["→"]);
  for(let i=0;i<150;i++) step(g);
  expect([g.sheet,g.pos,g.key,g.rudder]).toEqual([sheet,0,null,0]);
});

test.each([true,false])("横波で滑った直後に指示を解除するかで復帰と落水が分かれる（解除 %s）", release => {
  const g = preview("storm");
  for(let i=0;i<152;i++) step(g);
  g.queue.push(["↑","ArrowUp"]);
  for(let i=0;i<32;i++) step(g);
  expect(g.hang).toBeGreaterThan(0);
  if(release) g.queue.push(["↑"]);
  for(let i=0;i<186;i++) step(g);
  expect(g.result).toBe(release ? "" : "落水");
  if(release) expect([g.rail,g.key,g.recovery]).toEqual([0,null,0]);
});

test("長時間の航海でも出発点と終了位置が海図に収まる", () => {
  const g = start(), track = new Track();
  for(let i=1;i<=4500;i++) {
    g.time=i;
    g.x=-i;
    g.y=i*Math.sin(i/25);
    track.record(g);
  }
  const chart=track.chart();
  expect(track.points.length).toBeLessThanOrEqual(1200);
  for(const [x,y] of [chart.port,chart.end,chart.tower]) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(380);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(90);
  }
});
