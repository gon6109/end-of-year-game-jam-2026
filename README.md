# 夜明けの入江

一人乗りのヨットで三つの嵐を越え、夜明けの島を目指す短編航海アクション。船乗りの体は一つ。今すぐ帆をたたむか、先に船尾に戻って波に備えるか、移動にかかる時間を読んで操船する。

![夜明けの入江のタイトル画面](docs/screenshots/title.jpg)

## すぐに遊ぶ

- 単体版は [dawn-cove.html](dawn-cove.html) をブラウザで開く。CSS と JavaScript を内蔵しているので、ネットワーク接続は不要。
- 配信用の [dawn-cove.zip](dawn-cove.zip) は展開して index.html と assets を同じ階層で公開する。

## 起動

Windows の Edge で、同梱の Node.js 24.14.0 とインストール済みの依存関係を使って動作確認した。

```powershell
.\node-v24.14.0-win-x64\node.exe node_modules/vite/bin/vite.js --port 5182
```

[http://localhost:5182/](http://localhost:5182/) を開き、Enter または「出航する」で開始。WebGPU を使えない場合は Canvas 2D に切り替わる。[Canvas 2D を指定する](http://localhost:5182/?canvas)こともできる。

Node.js 24 系と npm が PATH にある環境で依存関係を入れ直す場合は `npm ci`、起動は `npm run dev`。この場合はターミナルに表示された URL を開く。

## 遊び方

- 金色の矢印が真上を向くように ← → で舵を切る。水色の矢印とマストの旗は船上で感じる風が流れる向き。
- ↑ でシートを引き、↓ で緩める。出航直後はまず上限を 30° 前後にすると風を受けやすい。実際の帆の向きは風とシートの長さで決まる。
- W で帆を広げ、S でたたむ。傾きが強すぎる状態が 3 秒続くと転覆する。
- キーや画面ボタンは長押し。船乗りが持ち場に着くと操作が始まる。新しい指示で割り込み、離すと止まる。
- 最初の横波は出航から 20 秒後。移動中に波で足を滑らせたらすぐ手を離し、1 秒待ってよじ登る。3 秒以内に戻れないと落水する。
- Esc または右上の一時停止ボタンで手引きを開く。到着・失敗後は航海日誌から再挑戦できる。

## スコア

最も灯台に近づいた時点の進捗 1 m につき 5 点、到着で 3,000 点、速さで最大 2,000 点。後退と再接近による重複加点はない。最高点を同じブラウザ・同じ配信元に保存する。保存が制限された場合はページを閉じるまで保持する。

## 演出の確認

F2 でデバッグメニューを開く。転覆、落水、到着、最初の横波の 3 秒前を選ぶとプレビューを開始する。プレビューの得点は保存しない。「出航時に戻す」と再挑戦は通常の航海になる。メニューを Esc で閉じると中断した状態から再開する。

## 航海の様子

| 嵐 | 最後の凪 | 夜明け | 航海日誌 |
| --- | --- | --- | --- |
| ![嵐](docs/screenshots/storm.jpg) | ![灯台](docs/screenshots/beacon.jpg) | ![夜明け](docs/screenshots/dawn.jpg) | ![到着](docs/screenshots/arrival.jpg) |

## テストと配信

`npm test` で自動検証、`npm run build` で型検査と配信用ファイルの生成を行う。単体 HTML を再生成するときは `npm run standalone`。配信には dist の内容を HTTP サーバーに置く。WebGPU は localhost または HTTPS で利用する。

- [ゲーム設計](docs/game-design.md)
- [初回プロトタイプ](docs/prototype.md)
- [技術仕様](docs/technical-spec.md)
- [WebGPU のルック方針](docs/webgpu-look.md)
