import { start, release, step, clock, type Key } from "./game";
import { preview, resultDelay } from "./ending";
import { draw } from "./draw";
import { initSea } from "./gpu";
import { floatHull } from "./sea";
import { el, instruments, showLog } from "./hud";
import { score, loadBest, saveBest, Track } from "./score";

let ocean: Awaited<ReturnType<typeof initSea>>;
if (!new URLSearchParams(location.search).has("canvas"))
  initSea().then(render => ocean = render).catch(console.error);

const main = el("main");
const debug = el("#debug") as HTMLDetailsElement;
const guide = el("#guide");
let game = start(), tick = clock(), track = new Track();
let opening = true, demo = false, best = loadBest();
let last = performance.now();
function resetInput() {
  release(game);
  last = performance.now();
}
window.onblur = window.onfocus = document.onvisibilitychange = resetInput;
debug.ontoggle = resetInput;

function begin(kind = "start") {
  opening = kind === "title";
  demo = !opening && kind !== "start";
  game = demo ? preview(kind) : start();
  if (opening) {
    // 本編と独立した、最後の嵐より後の静かな海を使う。
    Object.assign(game, { time: 120, heading: 1.14, wind: 1.95, apparentSpeed: 9, boom: .85 });
  }
  track = new Track();
  tick = clock();
  resetInput();
  main.classList.toggle("opening", opening);
  main.classList.remove("keyboard");
  el("#best").hidden = !best;
  el("#best").textContent = "自己ベスト　" + best.toLocaleString() + " pt";
  el("#title").hidden = !opening;
  el("#play").hidden = opening;
  guide.hidden = el("#result").hidden = true;
  (document.activeElement as HTMLElement)?.blur();
}

function toggleGuide() {
  if (game.result || debug.open) return;
  resetInput();
  guide.hidden = !guide.hidden;
  el("#guideTitle").textContent = opening ? "出航の準備" : "一時停止";
  el("#resume").textContent = opening ? "出航する" : "航海に戻る";
  el("#play").hidden = opening || !guide.hidden;
  el("#title").hidden = !opening || !guide.hidden;
  if (!guide.hidden) el("#resume").focus();
  else (opening ? el("#how") : el("#pause")).focus({preventScroll:true});
}

el("#start").onclick = el("#retry").onclick = () => begin();
el("#how").onclick = el("#pause").onclick = toggleGuide;
el("#resume").onclick = () => opening ? begin() : toggleGuide();
for (const button of document.querySelectorAll<HTMLElement>(".home"))
  button.onclick = () => begin("title");
for (const button of debug.querySelectorAll("button")) {
  button.onclick = () => {
    debug.open = false;
    begin(button.dataset.scene);
  };
}

function active() {
  return !debug.open && guide.hidden && document.hasFocus() && !document.hidden;
}
function input(id: string, key?: string) {
  if (active() && !opening && !game.result)
    game.queue.push([id, key as Key | undefined]);
}
window.onkeydown = window.onkeyup = e => {
  const pressed = e.type === "keydown" && !e.repeat;
  if (e.key === "F2" || e.key === "Escape") {
    e.preventDefault();
    if (pressed) {
      if (debug.open) debug.open = false;
      else if (e.key === "F2") debug.open = true;
      else if (!opening || !guide.hidden) toggleGuide();
    }
    return;
  }
  if (debug.open || !guide.hidden) return;
  if (e.key === "Enter" && (opening || !el("#result").hidden)) {
    if (e.target instanceof HTMLButtonElement && !e.repeat) return;
    e.preventDefault();
    if (pressed) begin();
    return;
  }
  const key = /^[ws]$/i.test(e.key) ? "Key" + e.key.toUpperCase() : e.key;
  if (!/^(Arrow(Up|Down|Left|Right)|Key[WS])$/.test(key)) return;
  e.preventDefault();
  if (pressed) main.classList.add("keyboard");
  if (!e.repeat) input(key, pressed ? key : undefined);
};
main.onpointermove = () => main.classList.remove("keyboard");
for (const b of document.querySelectorAll<HTMLButtonElement>("nav button")) {
  b.onpointerdown = e => {
    main.classList.remove("keyboard");
    b.setPointerCapture(e.pointerId);
    input(String(e.pointerId), b.id);
  };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = e => input(String(e.pointerId));
}

function advance() {
  if (opening) {
    game.time += 1 / 60;
    game.cloudY -= 9 / 60;
    floatHull(game, 1 / 60);
    return;
  }
  const finished = !!game.result;
  step(game);
  if (finished) return;
  track.record(game);
  if (game.result) {
    release(game);
    if (!demo) {
      best = Math.max(best, loadBest());
      const points = score(game).total;
      if (points > best) saveBest(points);
    }
  }
}

function frame(now: number) {
  const running = active();
  if (running) tick(Math.max(0, now - last) / 1000, advance);
  last = now;
  const gpu = ocean?.(game, opening) ?? false;
  draw(game, gpu, opening);
  if (debug.open) el("#renderer").textContent = gpu ? "WebGPU" : "Canvas 2D";
  if (!opening && !game.result && guide.hidden) instruments(game);
  if (game.result) {
    el("#play").hidden = true;
    if (game.elapsed >= resultDelay(game) && el("#result").hidden) {
      showLog(game, track, best, demo);
      if (!demo) best = Math.max(best, score(game).total);
    }
  }
  requestAnimationFrame(frame);
}
begin("title");
requestAnimationFrame(frame);
