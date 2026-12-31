import { panorama } from "./panorama";
import { adjustsArea } from "./game";
import { endingScene, ease } from './ending';
import { type Game, events, config, storms } from "./game";
const c = document.querySelector("canvas")!.getContext("2d")!;
const cream = "#fff3d2",
  gold = "#ffbf61",
  ink = "#10283b";
const { sin, cos, abs } = Math;
function dot(x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
function line(color: string, width: number, ...points: number[]) {
  c.beginPath();
  c.strokeStyle = color;
  c.lineWidth = width;
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.stroke();
}
function boat(g: Game) {
  c.save();
  c.translate(640 + 16 * g.heel, 395 + sin(g.time * 4) * g.storm * 3);
  if (g.result === "転覆") c.rotate(1.42 * ease(g.elapsed/2.3));
  c.scale(1 - abs(g.heel) * 0.14, 1);
  const hull = new Path2D(
    "M0 -230 Q135 -75 72 217 Q0 239 -72 217 Q-135 -75 0 -230",
  );
  c.fillStyle = "#ba7650";
  c.fill(hull);
  c.strokeStyle = cream;
  c.lineWidth = 10;
  c.stroke(hull);
  c.save();
  c.clip(hull);
  for (let i = -6; i <= 6; i++) line("#874836", 2, i * 15, -230, i * 15, 230);
  if (g.danger)
    ((c.fillStyle = "#239abcaa"),
      c.fillRect(g.heel > 0 ? 50 : -110, -150, 60, 380));
  c.restore();
  const tiller = -42 * g.rudder;
  line(ink, 12, 0, 218, tiller, 139);
  dot(0, -80, 17, ink);
  c.save();
  c.translate(0, -80);
  c.rotate(-g.boom);
  c.fillStyle = "#fff5d5c9";
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(
    g.area *
      (45 * Math.sign(g.boom) +
        (abs(g.boom) < 0.25 ? sin(g.time * 32) * 14 : 0)),
    100,
    0,
    192,
  );
  c.fill();
  line(ink, 6, 0, 0, 0, 192);
  c.restore();
  line(cream, 3, -38, -105, -38, -28, -60, 10);
  const y = 137 - g.pos * 185;
  const x = g.hang ? g.rail * (99 + (g.result === '落水' ? 85 * ease(g.elapsed) : 0)) : -30 - g.heel * 18;
  const stride = g.walking ? sin(g.time * 19) * 10 : 0;
  const hoisting = adjustsArea(g.key) && !g.walking && !g.hang && g.pos === 1;
  const pull = hoisting
    ? sin(g.area * 30) * 20
    : g.key === "ArrowUp" && g.pos === 1
      ? sin(g.sheet * 0.4) * 11
      : 0;
  line(ink, 13, x - 15, y + stride, x, y, x + 15, y - stride);
  line(gold, 15, x - 19, y, x + 19, y);
  line(
    gold,
    9,
    x + 16,
    y,
    g.hang ? x * 0.75 : g.walking ? x + 22 : g.pos === 0 ? tiller : -38,
    g.hang ? y - 20 : g.walking ? y + stride : g.pos === 0 ? 139 : -65 + pull,
  );
  line(gold, 9, x - 17, y, x - 22, y - 15 - stride);
  dot(x, y + pull * 0.4, 16, ink);
  dot(
    x,
    y +
      (g.walking &&
      (g.key === "ArrowUp" || g.key === "ArrowDown" || adjustsArea(g.key))
        ? -6
        : 4),
    13,
    gold,
  );
  c.restore();
}
export function draw(game: Game, gpu = false, opening = false) {
  c.clearRect(0, 0, 1280, 720);
  if (gpu) return;
  const g = endingScene(game);
  if (opening || g.result === "入江に到着") return panorama(c, g, opening);
  const t = g.time,
    d = g.dawn;
  const dark = g.storm
    ? 1
    : storms.some((s) => s.start > t && s.start - t < 3)
      ? 0.5
      : 0;
  const sky = c.createLinearGradient(0, 0, 0, 720);
  sky.addColorStop(0, "#081331");
  sky.addColorStop(
    0.18,
    `rgb(${31 + 220 * d ** 2},${61 + 95 * d},${100 + 60 * d})`,
  );
  sky.addColorStop(0.181, d > .94 ? "#cf9374" : "#18617a");
  sky.addColorStop(0.45, "#114663");
  sky.addColorStop(1, "#06233d");
  c.fillStyle = sky;
  c.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 94; i++)
    dot((i * 317) % 1280, (i * 71) % 120, (i % 3) * 0.6, cream);
  if (d < .46) {
    const glow = c.createRadialGradient(850, 67, 10, 850, 67, 130);
    glow.addColorStop(0, "#abdcff66");
    glow.addColorStop(1, "#75bcff00");
    c.globalAlpha = 1 - ease((d - .2) / .26);
    c.fillStyle = glow;
    c.fillRect(720, 0, 260, 130);
    dot(850, 67, 20, "#e0f5ff");
    for (let i=0;i<100;i++) {
      const x = 850 + Math.sin(i*36.1+t*.45)*(12+i*1.3);
      line("#a7e5ff55", 1+i*.025, x, 133+i*6, x+17+i*.28, 133+i*6);
    }
    c.globalAlpha = 1;
  }
  if (d >= 0.95) {
    dot(640, 130 - 1110 * (d - 0.95), 32, cream);
    for (let i = 0; i < 70; i++)
      line(
        "#ffd58477",
        4,
        640 + sin(i * 15) * i * 2,
        134 + i * 8,
        660 + sin(i * 15) * i * 2,
        134 + i * 8,
      );
  }
  c.fillStyle = "#071531";
  c.globalAlpha = d;
  c.fill(new Path2D("M405 130L550 85L615 116L713 78L888 130Z"));
  c.globalAlpha = 1;
  c.fillStyle = "rgba(6,15,35," + dark * 0.6 + ")";
  c.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 400; i++) {
    const x = (i * 487 + sin(i * 117) * 283 + 15 * sin(t + i)) % 1280,
      y = 132 + ((i * 101 + abs(sin(i * 31)) * 170 + g.time * 9 + g.x * 2) % 588);
    line(
      i % 4 ? "#72dbeb33" : "#9de9ed66",
      2,
      x,
      y,
      x + 12 + (i % 34),
      y + sin(t + i) * 4,
    );
    if (g.storm)
      line(
        "#c6efff55",
        2,
        (i * 97) % 1310,
        (i * 47 + t * 580) % 720,
        ((i * 97) % 1310) - 13,
        ((i * 47 + t * 580) % 720) + 31,
      );
  }
  const bearing =
    Math.atan2(config.distance + config.radius - g.x, -g.y) - g.heading;
  const bx = 640 + 535 * sin(bearing),
    by = 361 - 244 * cos(bearing);
  if (g.distance < 200) dot(bx, by, 75, "#ffdb7455");
  line(cream, 14, bx, by, bx, by - 36);
  line("#ee6440", 15, bx, by - 17, bx, by - 26);
  dot(bx, by - 41, 23, "#ffd85b44");
  dot(bx, by - 41, 9, gold);
  for (const e of events) {
    const left = e.time - t;
    if (left <= 0 || left > config.warning || g.result) continue;
    if (!e.gust) {
      c.save();
      c.translate(640, 390);
      c.rotate(e.from - g.heading);
      for (let i = -15; i <= 15; i++)
        dot(i * 22, -100 - left * 140 + sin(i) * 6, 10, cream);
      c.restore();
    }
  }
  if (g.speed > .1) {
    for (let i = 0; i < 45; i++) {
      const y = 200 + ((i * 11 + t * g.speed * 24) % 510);
      for (const sign of [-1, 1])
        dot(
          640 + sign * (74 + (y - 200) * 0.15 + sin(i) * 9),
          y,
          5,
          "#afffff66",
        );
    }
  }
  boat(g);
  const x = 701 + g.heel * 16, y = 550 + sin(t*4)*g.storm*3;
  const lamp = c.createRadialGradient(x,y,4,x,y,88);
  lamp.addColorStop(0, "#fffbd6");
  lamp.addColorStop(.14, "#ffb445bb");
  lamp.addColorStop(1, "#ff901800");
  c.fillStyle = lamp;
  if (g.result !== "転覆") c.fillRect(x-88,y-88,176,176);
}
