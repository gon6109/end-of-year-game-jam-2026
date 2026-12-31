import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// 配信版と同じ JS と CSS を一つの HTML にまとめる。
const read = path => readFileSync(join("dist", path), "utf8");
let html = read("index.html");
const script = html.match(/<script [^>]*src="(\.\/assets\/[^"]+\.js)"[^>]*><\/script>/);
const style = html.match(/<link rel="stylesheet" [^>]*href="(\.\/assets\/[^"]+\.css)"[^>]*>/);
if (!script || !style) throw Error("配信ファイルが見つかりません。先にビルドしてください。");
const js = read(script[1]);
const css = read(style[1]);
if (/<\/script/i.test(js) || /<\/style/i.test(css))
  throw Error("このビルドには HTML に直接埋め込めない文字列があります。");
html = html.replace(script[0], () => '<script type="module">' + js + '</script>')
  .replace(style[0], () => '<style>' + css + '</style>');
writeFileSync("dawn-cove.html", html);