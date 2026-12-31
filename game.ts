import { floatHull } from './sea';
export const rad = Math.PI / 180;
export const config = {
  distance: 1000,
  radius: 65,
  turn: 42 * rad,
  walk: 1,
  trim: 90,
  sailSeconds: 2,
  warning: 3,
  speed: 8,
  drag: 0.42,
  efficiency: 1.65,
};
export const storms = [
  {
    start: 15,
    length: 20,
    events: [
      [5, 0, 0.8, 1],
      [13, 1, 1, 5],
    ],
  },
  {
    start: 47,
    length: 25,
    events: [
      [7, 0, 1, 1],
      [8, 1, 1, 5],
      [19, 0, 0.9, 1],
    ],
  },
  {
    start: 82,
    length: 30,
    events: [
      [5, 0, 1, 1],
      [6, 1, 1, 5],
      [17, 0, -1, 1],
      [18, 1, -1, 6],
      [27, 0, -1, 1],
    ],
  },
];
export const events = storms.flatMap((s) =>
  s.events.map(([offset, type, power, duration]) => ({
    time: s.start + offset,
    gust: !!type,
    power,
    duration,
    from: power > 0 ? 0 : 180 * rad,
  })),
);
export type Key =
  "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight" | "KeyW" | "KeyS";
export function adjustsArea(key: Key | null) {
  return key === "KeyW" || key === "KeyS";
}
export function start() {
  return {
    level: [0,0,0,0], velocity: [0,0,0,0],
    x: 0,
    y: 0,
    heading: 76 * rad,
    time: 0,
    speed: 0,
    pos: 0,
    sheet: 90,
    area: 1,
    boom: 0,
    boomVelocity: 0,
    wind: 0,
    apparentSpeed: 0,
    cloudX: 0,
    cloudY: 0,
    heel: 0,
    rudder: 0,
    walking: false,
    storm: 0,
    distance: config.distance,
    dawn: 0,
    danger: 0,
    hang: 0,
    rail: 0,
    recovery: 0,
    result: "",
    elapsed: 0,
    held: new Set<string>(),
    active: "",
    key: null as Key | null,
    queue: [] as [string, Key?][],
  };
}
export type Game = ReturnType<typeof start>;
export function release(g: Game) {
  g.queue.length = 0;
  g.held.clear();
  g.active = "";
  g.key = null;
  g.rudder = 0;
  g.walking = false;
}
export function navigate(g: Game) {
  g.distance = Math.max(
    0,
    Math.hypot(config.distance + config.radius - g.x, g.y) - config.radius,
  );
  g.dawn = Math.max(g.dawn, 1 - g.distance / config.distance);
  if (!g.distance) {
    g.result = "入江に到着";
    g.storm = 0;
  }
}
const { sin, cos, abs, min, max } = Math;
export function step(g: Game, dt = 1 / 60) {
  if (g.result) {
    g.elapsed += dt;
    return;
  }
  for (const [id, key] of g.queue) {
    if (key) {
      if (g.held.has(id)) continue;
      g.held.add(id);
      g.active = id;
      g.key = key;
    } else {
      g.held.delete(id);
      if (g.active === id) {
        g.key = null;
        g.active = "";
      }
    }
  }
  g.queue.length = 0;
  const t = (g.time += dt);
  g.storm = storms.findIndex((s) => t >= s.start && t < s.start + s.length) + 1;
  let wind = g.storm ? 12 : 9;
  let source = t >= 96 && t < 112 ? Math.PI : 0;
  let wave = 0;
  for (const e of events) {
    const age = t - e.time;
    if (age < 0 || age >= e.duration) continue;
    if (e.gust) {
      wind += 13 * abs(e.power);
      source = e.from;
    } else {
      wave = sin(g.heading - e.from) * abs(e.power);
      if (age < dt && abs(wave) > 0.75 && g.walking && g.key) {
        g.rail = Math.sign(wave);
      }
    }
  }
  g.rudder = 0;
  g.walking = false;
  if (g.rail) {
    g.hang += dt;
    g.recovery = g.key ? 0 : g.recovery + dt;
    if (g.recovery >= 1) {
      g.rail = g.hang = g.recovery = 0;
      release(g);
    } else if (g.hang >= 3 - 1e-9) g.result = "落水";
  } else if (g.key) {
    const target = Number(g.key !== "ArrowLeft" && g.key !== "ArrowRight");
    const rate = config.walk * max(0.25, 1 - abs(g.heel) * 0.65);
    const work = dt - abs(target - g.pos) / rate;
    if (work < 0) {
      g.walking = true;
      g.pos += Math.sign(target - g.pos) * rate * dt;
    } else {
      g.pos = target;
      if (adjustsArea(g.key)) {
        const delta = ((g.key === "KeyW" ? 1 : -1) * work) / config.sailSeconds;
        g.area = max(0, min(1, g.area + delta));
      } else if (target)
        g.sheet = max(
          0,
          min(
            90,
            g.sheet + config.trim * work * (g.key === "ArrowUp" ? -1 : 1),
          ),
        );
      else g.rudder = ((g.key === "ArrowRight" ? 1 : -1) * work) / dt;
    }
  }
  g.heading += (config.turn * g.rudder + wave * 24 * rad) * dt;
  // 風向は風が来る方角。雲の移動量は船の旋回に依存しない世界座標で積算する。
  g.cloudX -= wind * sin(source) * dt;
  g.cloudY -= wind * cos(source) * dt;
  const angle = source - g.heading;
  const side = -wind * sin(angle);
  const forward = -wind * cos(angle) - g.speed;
  g.wind = Math.atan2(side, forward);
  g.apparentSpeed = Math.hypot(side,forward);
  const incidence = Math.PI - abs(g.wind);
  const cross = side * cos(g.boom) + forward * sin(g.boom);
  const limit = g.sheet * rad;
  g.boomVelocity += (g.area * cross * abs(cross) * 0.38 - 3 * g.boomVelocity) * dt;
  g.boom += g.boomVelocity * dt;
  if (abs(g.boom) >= limit) {
    g.boom = Math.sign(g.boom) * limit;
    g.boomVelocity = 0;
  }
  const error = abs(g.boom) - incidence * 0.55;
  const drive = max(0, min(1, (incidence - 25 * rad) / 0.7));
  const force = g.area * cross * abs(cross);
  g.heel = (cos(g.boom) * force) / 400 + wave * 0.8;
  g.danger = abs(g.heel) > 1 ? g.danger + dt : 0;
  if (g.danger >= 3 - 1e-9) g.result = "転覆";
  const goal =
    config.speed *
    g.area *
    min(1, max(0, cross * sin(g.boom) / 2)) *
    drive *
    Math.exp(-config.efficiency * error ** 2) *
    (1 - config.drag * min(1, abs(g.heel)));
  g.speed += (goal - g.speed) * dt * 0.65;
  floatHull(g, dt);
  g.x += sin(g.heading) * g.speed * dt;
  g.y += cos(g.heading) * g.speed * dt;
  if (!g.result) navigate(g);
}
export function clock() {
  let remainder = 0;
  return (seconds: number, advance: () => void) => {
    remainder += seconds * 60;
    while (remainder >= 1 - 1e-9) {
      advance();
      remainder--;
    }
  };
}

