import { config, type Game } from "./game";

export function duration(seconds: number) {
  const tenths = Math.floor(seconds * 10 + 1e-7);
  const pad = (v: number) => String(v).padStart(2, "0");
  return pad(Math.floor(tenths / 600)) + ":" + pad(Math.floor(tenths / 10) % 60) + "." + tenths % 10;
}

export function score(g: Game) {
  const arrived = g.result === "入江に到着";
  const meters = Math.floor(g.dawn * config.distance + 1e-7);
  const progress = meters * 5;
  const arrival = arrived ? 3000 : 0;
  const fastest = config.distance / config.speed;
  const speed = arrived ? Math.round(2000 * (fastest / Math.max(fastest, g.time)) ** 2) : 0;
  return { meters, progress, arrival, speed, total: progress + arrival + speed };
}

// 記録を禁止したブラウザでも、同じページ内での再挑戦には記録を残す。
const storageKey = "yoake.best.v1";
export function loadBest() {
  try {
    const n = Number(localStorage.getItem(storageKey));
    if (Number.isInteger(n) && n >= 0 && n <= 10000) return n;
  } catch {}
  return 0;
}

export function saveBest(points: number) {
  try { localStorage.setItem(storageKey, String(points)); } catch {}
}

type Point = [number, number];
export class Track {
  points: Point[] = [[0, 0]];
  interval = 1;
  next = 1;

  record(g: Game) {
    if (g.time < this.next && !g.result) return;
    this.points.push([g.x, g.y]);
    this.next = g.time + this.interval;
    if (this.points.length > 1200) {
      this.interval *= 2;
      this.points = this.points.filter((_, i) => i % 2 === 0);
    }
  }

  // 北を上に固定し、出発点と灯台を含む航跡全体を同じ縮尺で収める。
  chart() {
    const tower = config.distance + config.radius;
    const xs = this.points.map(p => p[0]), ys = this.points.map(p => p[1]);
    const left = Math.min(...xs), right = Math.max(tower, ...xs);
    const top = Math.max(...ys), bottom = Math.min(...ys);
    const scale = Math.min(344 / (right - left), 68 / Math.max(1, top - bottom));
    const project = ([x,y]: Point) => [
      190 + (x - (left + right) / 2) * scale,
      45 - (y - (top + bottom) / 2) * scale,
    ];
    return { route: this.points.map(project).join(" "), port: project([0,0]),
      end: project(this.points[this.points.length-1]), tower: project([tower,0]), radius: config.radius * scale };
  }
}