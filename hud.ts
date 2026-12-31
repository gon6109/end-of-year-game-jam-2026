import { config, events, storms, type Game } from "./game";
import { duration, score, type Track } from "./score";

export const el = (selector: string) => document.querySelector<HTMLElement>(selector)!;
function text(selector: string, value: string) {
  const node = el(selector);
  if (node.textContent !== value) node.textContent = value;
}

const buttons = document.querySelectorAll<HTMLButtonElement>("nav button");
export function instruments(g: Game) {
  const bearing = Math.atan2(config.distance + config.radius - g.x, -g.y) - g.heading;
  el("#needle").setAttribute("transform", "rotate(" + bearing * 180 / Math.PI + " 26 26)");
  el("#windArrow").setAttribute("transform", "rotate(" + g.wind * 180 / Math.PI + ")");
  text("#distance", Math.ceil(g.distance) + " m");
  text("#weather", g.storm ? "嵐　" + g.storm + " / " + storms.length : "凪");
  text("time", duration(g.time).slice(0,-2));
  text("#speed", g.speed.toFixed(1) + " m/s");
  text("#area", Math.round(g.area * 100) + " %");
  text("#sheet", Math.round(g.sheet) + "°");
  for (const b of buttons) b.classList.toggle("active", b.id === g.key);
  const gust = events.find(e => e.gust && g.time < e.time && e.time - g.time <= config.warning);
  el("#wind").classList.toggle("gust", !!gust);
  const wave = events.find(e => !e.gust && g.time < e.time && e.time - g.time <= config.warning);
  const notice = wave ? "横波　" + Math.ceil(wave.time - g.time) + " 秒" : "";
  const wind = gust ? "突風　" + Math.ceil(gust.time - g.time) + " 秒" : "";
  el("#alert").hidden = !wave && !gust;
  text("#alert", [notice, wind].filter(Boolean).join("　/　"));

  let message = "", fraction = 0;
  if (g.hang) {
    message = g.key ? "手を離してよじ登る" : "よじ登っている…";
    fraction = g.key ? 1 - g.hang / 3 : g.recovery;
  } else if (g.danger) {
    message = "転覆注意　帆をたたむか、シートを緩める";
    fraction = 1 - g.danger / 3;
  } else if (g.walking) {
    const helm = g.key === "ArrowLeft" || g.key === "ArrowRight";
    message = helm ? "船尾へ" : "マストへ";
    fraction = helm ? 1 - g.pos : g.pos;
  } else if (!g.key && g.time < 12 && g.sheet > 65) {
    message = "↑ を長押ししてシートを 30° 前後まで引こう";
  } else if (!g.key && g.time > 5 && g.speed < .45) {
    message = g.area < .2 ? "W で帆を広げる" :
      Math.abs(g.wind) > 2.7 ? "風上を避けて舵を切る" :
      g.sheet < 10 ? "↓ でシートを緩める" : "↑ でシートを引いて風を受ける";
  }
  el("#status").hidden = !message;
  el("#status").classList.toggle("danger", !!(g.hang || g.danger));
  text("#status span", message);
  el("#status i").style.width = fraction * 100 + "%";
}

export function showLog(g: Game, track: Track, best: number, demo: boolean) {
  const record = score(g);
  text("#logType", demo ? "演出プレビュー" : record.arrival ? "入港" : "航海終了");
  text("#result h2", g.result);
  text("#epilogue", record.arrival ? "帆を降ろす。入江に、朝が来た。" :
    g.result === "転覆" ? "次は突風の前に、少し帆をたたもう。" : "舷につかまったら、手を離して一秒待とう。");
  text("#time", duration(g.time));
  text("#progress", "灯台に近づいた距離　" + record.meters + " m");
  text("#points", record.progress.toLocaleString());
  text("#bonus", "+" + record.arrival.toLocaleString());
  text("#fast", "+" + record.speed.toLocaleString());
  text("#record", demo ? "保存対象外" : record.total > best ? "自己ベスト更新" : "自己ベスト　" + best.toLocaleString());
  text("#score", record.total.toLocaleString() + " pt");
  const chart = track.chart();
  el("#route").setAttribute("points", chart.route);
  for (const name of ["port", "tower", "end"] as const) {
    el("#" + name).setAttribute("transform", "translate(" + chart[name] + ")");
  }
  el("#goal").setAttribute("transform", "translate(" + chart.tower + ")");
  el("#goal").setAttribute("r", String(chart.radius));
  el("#result").hidden = false;
}
